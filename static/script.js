// ── STATE ──
let allTasks = [];
let currentDraggedTask = null;
let dragOverColumn = null;
let editingTaskId = null;

// ── INIT ──
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    initModal();
    initSearch();
    initFilters();
    loadTasks();
    loadStats();
});

// ── THEME ──
function initTheme() {
    const btn = document.getElementById('themeBtn');
    if (localStorage.getItem('theme') === 'dark') {
        document.body.classList.add('dark');
        btn.innerHTML = '<i class="ti ti-sun"></i>';
    }
    btn.addEventListener('click', () => {
        const dark = document.body.classList.toggle('dark');
        localStorage.setItem('theme', dark ? 'dark' : 'light');
        btn.innerHTML = dark ? '<i class="ti ti-sun"></i>' : '<i class="ti ti-moon"></i>';
    });
}

// ── MODAL ──
function initModal() {
    document.getElementById('openTaskModal').addEventListener('click', () => openModal());
    document.getElementById('closeModal').addEventListener('click', closeModal);
    document.getElementById('cancelBtn').addEventListener('click', closeModal);
    document.getElementById('taskForm').addEventListener('submit', saveTask);

    document.getElementById('taskModal').addEventListener('click', (e) => {
        if (e.target === e.currentTarget) closeModal();
    });
}

function openModal(task = null) {
    editingTaskId = task ? task.id : null;
    const modal = document.getElementById('taskModal');
    const form = document.getElementById('taskForm');
    const heading = document.getElementById('modalHeading');

    form.reset();

    if (task) {
        heading.textContent = 'Edit task';
        document.getElementById('fTitle').value = task.title || '';
        document.getElementById('fDescription').value = task.description || '';
        document.getElementById('fStage').value = task.stage || 'Todo';
        document.getElementById('fPriority').value = task.priority || 'Medium';
        document.getElementById('fDueDate').value = task.due_date || '';
        document.getElementById('fTags').value = task.tags || '';
    } else {
        heading.textContent = 'New task';
    }

    modal.classList.remove('hidden');
    setTimeout(() => document.getElementById('fTitle').focus(), 100);
}

function closeModal() {
    document.getElementById('taskModal').classList.add('hidden');
    editingTaskId = null;
}

// ── SAVE TASK ──
async function saveTask(e) {
    e.preventDefault();

    const saveBtn = document.getElementById('saveBtn');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';

    const payload = {
        title: document.getElementById('fTitle').value.trim(),
        description: document.getElementById('fDescription').value.trim(),
        stage: document.getElementById('fStage').value,
        priority: document.getElementById('fPriority').value,
        due_date: document.getElementById('fDueDate').value || null,
        tags: document.getElementById('fTags').value.trim()
    };

    if (!payload.title) {
        showToast('Title is required', 'error');
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save task';
        return;
    }

    try {
        const url = editingTaskId ? `/api/tasks/${editingTaskId}` : '/api/tasks';
        const method = editingTaskId ? 'PUT' : 'POST';

        const res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!res.ok) throw new Error();

        closeModal();
        await loadTasks();
        await loadStats();
        showToast(editingTaskId ? 'Task updated' : 'Task created', 'success');

    } catch {
        showToast('Failed to save task', 'error');
    } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save task';
    }
}

// ── LOAD TASKS ──
async function loadTasks() {
    const board = document.getElementById('boardArea');
    board.innerHTML = `<div class="loading-overlay"><div class="spinner"></div> Loading…</div>`;

    try {
        const res = await fetch('/api/tasks');
        allTasks = await res.json();
        renderBoard();
    } catch {
        showToast('Failed to load tasks', 'error');
    }
}

async function loadStats() {
    try {
        const res = await fetch('/api/tasks/stats');
        const s = await res.json();
        setEl('statTotal', s.total);
        setEl('statTodo', s.todo);
        setEl('statInprogress', s.inprogress);
        setEl('statDone', s.done);
    } catch {}
}

function setEl(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = (val !== undefined && val !== null) ? val : '0';
}

// ── RENDER BOARD ──
function renderBoard() {
    const search = document.getElementById('searchInput').value.toLowerCase();
    const filterPriority = document.getElementById('filterPriority').value;
    const filterDue = document.getElementById('filterDue').value;
    const sortBy = document.getElementById('sortBy').value;

    let filtered = allTasks.filter(t => {
        const matchSearch = !search ||
            t.title.toLowerCase().includes(search) ||
            (t.description || '').toLowerCase().includes(search) ||
            (t.tags || '').toLowerCase().includes(search);

        const matchPriority = !filterPriority || t.priority === filterPriority;

        let matchDue = true;
        if (filterDue && t.due_date) {
            const today = new Date(); today.setHours(0,0,0,0);
            const due = new Date(t.due_date);
            if (filterDue === 'overdue') matchDue = due < today;
            else if (filterDue === 'today') matchDue = due.toDateString() === today.toDateString();
            else if (filterDue === 'week') {
                const weekEnd = new Date(today); weekEnd.setDate(weekEnd.getDate() + 7);
                matchDue = due >= today && due <= weekEnd;
            }
        } else if (filterDue && !t.due_date) {
            matchDue = false;
        }

        return matchSearch && matchPriority && matchDue;
    });

    if (sortBy === 'priority') {
        const order = { High: 0, Medium: 1, Low: 2 };
        filtered.sort((a, b) => (order[a.priority] ?? 1) - (order[b.priority] ?? 1));
    } else if (sortBy === 'due') {
        filtered.sort((a, b) => {
            if (!a.due_date) return 1;
            if (!b.due_date) return -1;
            return new Date(a.due_date) - new Date(b.due_date);
        });
    } else if (sortBy === 'title') {
        filtered.sort((a, b) => a.title.localeCompare(b.title));
    } else {
        filtered.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }

    const stages = ['Todo', 'In Progress', 'Done'];
    const colIds = { 'Todo': 'listTodo', 'In Progress': 'listInProgress', 'Done': 'listDone' };
    const countIds = { 'Todo': 'countTodo', 'In Progress': 'countInProgress', 'Done': 'countDone' };

    const boardHtml = `
        <div class="board">
            ${stages.map(stage => {
                const items = filtered.filter(t => t.stage === stage);
                const colClass = stage === 'Todo' ? 'col-todo' : stage === 'In Progress' ? 'col-inprogress' : 'col-done';
                return `
                <div class="column ${colClass}">
                    <div class="column-header">
                        <div class="column-title">
                            <span class="column-dot"></span>
                            ${stage}
                        </div>
                        <span class="column-count" id="count${stage.replace(' ','')}">${items.length}</span>
                    </div>
                    <div class="task-list" id="list${stage.replace(' ','')}" data-stage="${stage}">
                        ${items.length === 0 ? `
                            <div class="empty-state">
                                <div class="empty-state-icon"><i class="ti ti-checklist"></i></div>
                                <p>No tasks here</p>
                            </div>
                        ` : items.map(t => renderCard(t)).join('')}
                    </div>
                </div>`;
            }).join('')}
        </div>`;

    document.getElementById('boardArea').innerHTML = boardHtml;
    bindCardEvents();
    bindDropZones();
}

// ── RENDER CARD ──
function renderCard(task) {
    const prio = (task.priority || 'Medium');
    const prioClass = prio.toLowerCase();

    let dueHtml = '';
    if (task.due_date) {
        const today = new Date(); today.setHours(0,0,0,0);
        const due = new Date(task.due_date);
        const diff = Math.ceil((due - today) / (1000*60*60*24));
        let dueCls = '';
        let dueLabel = formatDate(task.due_date);
        if (diff < 0) { dueCls = 'overdue'; dueLabel = 'Overdue'; }
        else if (diff === 0) { dueCls = 'due-soon'; dueLabel = 'Today'; }
        else if (diff === 1) { dueCls = 'due-soon'; dueLabel = 'Tomorrow'; }
        else if (diff <= 3) dueCls = 'due-soon';
        dueHtml = `<span class="due-badge ${dueCls}"><i class="ti ti-calendar" style="font-size:10px"></i>${dueLabel}</span>`;
    }

    const tagsHtml = (task.tags || '').split(',')
        .map(t => t.trim()).filter(Boolean).slice(0, 2)
        .map(t => `<span class="tag-pill">${escHtml(t)}</span>`).join('');

    const descHtml = task.description
        ? `<p>${escHtml(task.description)}</p>` : '';

    return `
        <div class="task-card prio-${prioClass}"
             draggable="true"
             data-id="${task.id}">
            <div class="task-top">
                <h3>${escHtml(task.title)}</h3>
                <div class="task-actions-hover">
                    <button class="btn-icon edit" onclick="handleEdit(${task.id})" title="Edit">
                        <i class="ti ti-pencil" style="font-size:13px"></i>
                    </button>
                    <button class="btn-icon danger" onclick="handleDelete(${task.id})" title="Delete">
                        <i class="ti ti-trash" style="font-size:13px"></i>
                    </button>
                </div>
            </div>
            ${descHtml}
            <div class="task-meta">
                <span class="prio-badge ${prioClass}">${prio}</span>
                ${dueHtml}
                ${tagsHtml}
            </div>
        </div>`;
}

// ── BIND EVENTS ──
function bindCardEvents() {
    document.querySelectorAll('.task-card').forEach(card => {
        card.addEventListener('dragstart', (e) => {
            currentDraggedTask = parseInt(card.dataset.id);
            card.classList.add('dragging');
            e.dataTransfer.effectAllowed = 'move';
        });
        card.addEventListener('dragend', () => {
            card.classList.remove('dragging');
            document.querySelectorAll('.task-list').forEach(l => l.classList.remove('drag-over'));
        });
    });
}

function bindDropZones() {
    document.querySelectorAll('.task-list').forEach(list => {
        list.addEventListener('dragover', (e) => {
            e.preventDefault();
            document.querySelectorAll('.task-list').forEach(l => l.classList.remove('drag-over'));
            list.classList.add('drag-over');
        });
        list.addEventListener('dragleave', (e) => {
            if (!list.contains(e.relatedTarget)) list.classList.remove('drag-over');
        });
        list.addEventListener('drop', async (e) => {
            e.preventDefault();
            list.classList.remove('drag-over');
            const stage = list.dataset.stage;
            if (!currentDraggedTask || !stage) return;

            try {
                const res = await fetch(`/api/tasks/${currentDraggedTask}/move`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ stage })
                });
                if (!res.ok) throw new Error();
                // Optimistic update
                const t = allTasks.find(t => t.id === currentDraggedTask);
                if (t) t.stage = stage;
                renderBoard();
                loadStats();
            } catch {
                showToast('Failed to move task', 'error');
            }
            currentDraggedTask = null;
        });
    });
}

// ── SEARCH & FILTER ──
function initSearch() {
    let debounce;
    document.getElementById('searchInput').addEventListener('input', () => {
        clearTimeout(debounce);
        debounce = setTimeout(renderBoard, 200);
    });
}

function initFilters() {
    ['filterPriority', 'filterDue', 'sortBy'].forEach(id => {
        document.getElementById(id).addEventListener('change', renderBoard);
    });
}

// ── EDIT ──
function handleEdit(id) {
    const task = allTasks.find(t => t.id === id);
    if (task) openModal(task);
}

// ── DELETE ──
async function handleDelete(id) {
    if (!confirm('Delete this task?')) return;

    try {
        const res = await fetch(`/api/tasks/${id}`, { method: 'DELETE' });
        if (!res.ok) throw new Error();
        allTasks = allTasks.filter(t => t.id !== id);
        renderBoard();
        loadStats();
        showToast('Task deleted', 'success');
    } catch {
        showToast('Failed to delete task', 'error');
    }
}

// ── TOAST ──
function showToast(msg, type = '') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<i class="ti ti-${type === 'success' ? 'check' : 'alert-circle'}" style="font-size:14px"></i>${msg}`;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
}

// ── UTILS ──
function escHtml(s) {
    const d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
}

function formatDate(str) {
    if (!str) return '';
    const d = new Date(str + 'T00:00:00');
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}