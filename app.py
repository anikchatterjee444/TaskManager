from flask import Flask, render_template, request, redirect, url_for, session, jsonify
from werkzeug.security import generate_password_hash, check_password_hash
import sqlite3
from functools import wraps

app = Flask(__name__)
app.secret_key = "taskmanager_2026_secure_random_secret"

DATABASE = "taskmanager.db"


def get_db():
    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    cursor = conn.cursor()

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS users(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL
    )
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS tasks(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        stage TEXT DEFAULT 'Todo',
        priority TEXT DEFAULT 'Medium',
        due_date TEXT,
        tags TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(user_id) REFERENCES users(id)
    )
    """)

    # Migrate existing tables if needed
    try:
        cursor.execute("ALTER TABLE tasks ADD COLUMN priority TEXT DEFAULT 'Medium'")
    except:
        pass
    try:
        cursor.execute("ALTER TABLE tasks ADD COLUMN due_date TEXT")
    except:
        pass
    try:
        cursor.execute("ALTER TABLE tasks ADD COLUMN tags TEXT")
    except:
        pass

    conn.commit()
    conn.close()


init_db()


def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if "user_id" not in session:
            return redirect(url_for("login"))
        return f(*args, **kwargs)
    return decorated


@app.route("/")
def home():
    if "user_id" in session:
        return redirect(url_for("dashboard"))
    return redirect(url_for("login"))


@app.route("/register", methods=["GET", "POST"])
def register():
    if request.method == "POST":
        username = request.form.get("username")
        password = request.form.get("password")

        if not username or not password:
            return render_template("register.html", error="All fields are required.")

        hashed_password = generate_password_hash(password)

        try:
            conn = get_db()
            conn.execute("INSERT INTO users(username,password) VALUES(?,?)", (username, hashed_password))
            conn.commit()
            conn.close()
            return redirect(url_for("login"))
        except sqlite3.IntegrityError:
            return render_template("register.html", error="Username already exists.")

    return render_template("register.html")


@app.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        username = request.form.get("username")
        password = request.form.get("password")

        conn = get_db()
        user = conn.execute("SELECT * FROM users WHERE username=?", (username,)).fetchone()
        conn.close()

        if user and check_password_hash(user["password"], password):
            session["user_id"] = user["id"]
            session["username"] = user["username"]
            return redirect(url_for("dashboard"))

        return render_template("login.html", error="Invalid username or password.")

    return render_template("login.html")


@app.route("/logout")
def logout():
    session.clear()
    return redirect(url_for("login"))


@app.route("/dashboard")
@login_required
def dashboard():
    return render_template("dashboard.html", username=session["username"])


@app.route("/api/tasks", methods=["GET"])
@login_required
def get_tasks():
    conn = get_db()
    tasks = conn.execute(
        "SELECT * FROM tasks WHERE user_id=? ORDER BY created_at DESC",
        (session["user_id"],)
    ).fetchall()
    conn.close()
    return jsonify([dict(task) for task in tasks])


@app.route("/api/tasks/stats", methods=["GET"])
@login_required
def get_stats():
    conn = get_db()
    tasks = conn.execute(
        "SELECT stage, priority FROM tasks WHERE user_id=?",
        (session["user_id"],)
    ).fetchall()
    conn.close()

    stats = {"total": 0, "todo": 0, "inprogress": 0, "done": 0,
             "high": 0, "medium": 0, "low": 0}

    for t in tasks:
        stats["total"] += 1
        stage = t["stage"]
        if stage == "Todo": stats["todo"] += 1
        elif stage == "In Progress": stats["inprogress"] += 1
        elif stage == "Done": stats["done"] += 1

        pri = (t["priority"] or "Medium").lower()
        if pri == "high": stats["high"] += 1
        elif pri == "medium": stats["medium"] += 1
        elif pri == "low": stats["low"] += 1

    return jsonify(stats)


@app.route("/api/tasks", methods=["POST"])
@login_required
def create_task():
    data = request.get_json()
    title = data.get("title")
    description = data.get("description", "")
    stage = data.get("stage", "Todo")
    priority = data.get("priority", "Medium")
    due_date = data.get("due_date", None)
    tags = data.get("tags", "")

    if not title:
        return jsonify({"success": False, "message": "Title required"}), 400

    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO tasks(user_id,title,description,stage,priority,due_date,tags) VALUES(?,?,?,?,?,?,?)",
        (session["user_id"], title, description, stage, priority, due_date, tags)
    )
    conn.commit()
    task_id = cursor.lastrowid
    task = conn.execute("SELECT * FROM tasks WHERE id=?", (task_id,)).fetchone()
    conn.close()

    return jsonify({"success": True, "task": dict(task)})


@app.route("/api/tasks/<int:task_id>", methods=["PUT"])
@login_required
def update_task(task_id):
    data = request.get_json()

    conn = get_db()
    task = conn.execute(
        "SELECT * FROM tasks WHERE id=? AND user_id=?",
        (task_id, session["user_id"])
    ).fetchone()

    if not task:
        conn.close()
        return jsonify({"success": False, "message": "Task not found"}), 404

    conn.execute(
        "UPDATE tasks SET title=?,description=?,stage=?,priority=?,due_date=?,tags=? WHERE id=?",
        (
            data.get("title"),
            data.get("description"),
            data.get("stage"),
            data.get("priority", "Medium"),
            data.get("due_date"),
            data.get("tags", ""),
            task_id
        )
    )
    conn.commit()
    updated_task = conn.execute("SELECT * FROM tasks WHERE id=?", (task_id,)).fetchone()
    conn.close()

    return jsonify({"success": True, "task": dict(updated_task)})


@app.route("/api/tasks/<int:task_id>", methods=["DELETE"])
@login_required
def delete_task(task_id):
    conn = get_db()
    task = conn.execute(
        "SELECT * FROM tasks WHERE id=? AND user_id=?",
        (task_id, session["user_id"])
    ).fetchone()

    if not task:
        conn.close()
        return jsonify({"success": False}), 404

    conn.execute("DELETE FROM tasks WHERE id=?", (task_id,))
    conn.commit()
    conn.close()

    return jsonify({"success": True})


@app.route("/api/tasks/<int:task_id>/move", methods=["PUT"])
@login_required
def move_task(task_id):
    data = request.get_json()
    stage = data.get("stage")

    if stage not in ["Todo", "In Progress", "Done"]:
        return jsonify({"success": False}), 400

    conn = get_db()
    conn.execute(
        "UPDATE tasks SET stage=? WHERE id=? AND user_id=?",
        (stage, task_id, session["user_id"])
    )
    conn.commit()
    conn.close()

    return jsonify({"success": True})


if __name__ == "__main__":
    app.run(debug=True)
