const $ = (selector) => document.querySelector(selector);
const LABEL = { alta: 'Alta', media: 'Média', baixa: 'Baixa', pendente: 'Pendente', andamento: 'Em andamento', concluida: 'Concluída' };

let mode = 'login';
let tasks = [];
let editingId = null;

// ---------- API ----------
async function api(path, method = 'GET', body) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'taskflow' },
    body: body && JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/')) showLanding();
    throw new Error(data?.error ?? 'Não foi possível concluir.');
  }
  return data;
}

// Mostra o erro na tela em vez de falhar em silêncio.
async function safely(action, target = $('#app-error')) {
  target.textContent = '';
  try { await action(); } catch (err) { target.textContent = err.message; }
}

// ---------- Login e cadastro ----------
function showLanding() {
  $('#task-dialog').close();
  $('#app').hidden = true;
  $('#landing').hidden = false;
}

async function showApp(user) {
  $('#landing').hidden = true;
  $('#app').hidden = false;
  $('#user-name').textContent = user.name;
  $('#auth-form').reset();
  showView('tasks');
  await safely(loadTasks);
}

document.querySelectorAll('[data-mode]').forEach((button) => button.addEventListener('click', () => {
  mode = button.dataset.mode;
  document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', b === button));
  const register = mode === 'register';
  $('#name-field').hidden = !register;
  $('#name-field input').required = register;
  $('#auth-form').password.autocomplete = register ? 'new-password' : 'current-password';
  $('#auth-submit').textContent = register ? 'Criar minha conta →' : 'Entrar na minha conta →';
  $('#auth-error').textContent = '';
}));

$('#toggle-password').addEventListener('click', (e) => {
  const input = $('#auth-form').password;
  input.type = input.type === 'password' ? 'text' : 'password';
  e.target.textContent = input.type === 'password' ? 'Mostrar' : 'Ocultar';
});

$('#auth-form').addEventListener('submit', (e) => {
  e.preventDefault();
  safely(async () => {
    const user = await api(`/auth/${mode}`, 'POST', Object.fromEntries(new FormData(e.target)));
    await showApp(user);
  }, $('#auth-error'));
});

$('#logout').addEventListener('click', () => safely(async () => {
  await api('/auth/logout', 'POST');
  tasks = [];
  renderTasks();
  showLanding();
}));

// ---------- Tarefas ----------
function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}
const isLate = (t) => t.status !== 'concluida' && t.dueDate && t.dueDate < today();

async function loadTasks() {
  tasks = await api('/tasks');
  renderTasks();
}

// textContent (nunca innerHTML) evita XSS com o texto digitado pelo usuário.
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(text, label, onClick) {
  const node = el('button', '', text);
  node.type = 'button';
  node.setAttribute('aria-label', label);
  node.addEventListener('click', onClick);
  return node;
}

function renderTasks() {
  const open = tasks.filter((t) => t.status !== 'concluida');
  $('#s-open').textContent = open.length;
  $('#s-high').textContent = open.filter((t) => t.priority === 'alta').length;
  $('#s-late').textContent = tasks.filter(isLate).length;
  $('#s-done').textContent = tasks.length - open.length;

  const search = $('#f-search').value.trim().toLowerCase();
  const status = $('#f-status').value;
  const priority = $('#f-priority').value;
  const visible = tasks.filter((t) =>
    (!status || t.status === status) &&
    (!priority || t.priority === priority) &&
    `${t.title} ${t.description}`.toLowerCase().includes(search));

  $('#task-list').replaceChildren(...visible.map((t) => {
    const done = t.status === 'concluida';
    const item = el('li', `task ${t.priority}${done ? ' done' : ''}`);

    const check = el('input');
    check.type = 'checkbox';
    check.checked = done;
    check.setAttribute('aria-label', `Concluir: ${t.title}`);
    check.addEventListener('change', () => safely(async () => {
      await api(`/tasks/${t.id}`, 'PUT', { ...t, status: check.checked ? 'concluida' : 'pendente' });
      await loadTasks();
    }));

    const info = el('div', 'info');
    info.append(el('strong', '', t.title));
    if (t.description) info.append(el('p', '', t.description));
    const meta = el('div', 'meta');
    meta.append(el('span', `badge ${t.priority}`, LABEL[t.priority]), el('span', 'badge', LABEL[t.status]));
    if (t.dueDate) {
      const date = t.dueDate.split('-').reverse().join('/');
      meta.append(el('span', isLate(t) ? 'danger' : '', isLate(t) ? `Atrasada · ${date}` : `Prazo ${date}`));
    }
    info.append(meta);

    const actions = el('div', 'actions');
    actions.append(
      button('Editar', `Editar: ${t.title}`, () => openDialog(t)),
      button('Excluir', `Excluir: ${t.title}`, () => {
        if (confirm(`Excluir "${t.title}"?`)) {
          safely(async () => { await api(`/tasks/${t.id}`, 'DELETE'); await loadTasks(); });
        }
      }),
    );
    item.append(check, info, actions);
    return item;
  }));

  $('#empty').hidden = visible.length > 0;
  $('#empty').textContent = tasks.length ? 'Nenhuma tarefa com esses filtros.' : 'Você ainda não tem tarefas. Crie a primeira.';
}

function openDialog(task) {
  editingId = task?.id ?? null;
  const form = $('#task-form');
  form.reset();
  for (const field of ['title', 'description', 'priority', 'status', 'dueDate']) {
    form.elements[field].value = task?.[field] ?? { priority: 'media', status: 'pendente' }[field] ?? '';
  }
  $('#dialog-title').textContent = task ? 'Editar tarefa' : 'Nova tarefa';
  $('#task-error').textContent = '';
  $('#task-dialog').showModal();
}

$('#new-task').addEventListener('click', () => openDialog());
$('#cancel-task').addEventListener('click', () => $('#task-dialog').close());
$('#task-form').addEventListener('submit', (e) => {
  e.preventDefault();
  safely(async () => {
    const data = Object.fromEntries(new FormData(e.target));
    await api(editingId ? `/tasks/${editingId}` : '/tasks', editingId ? 'PUT' : 'POST', data);
    $('#task-dialog').close();
    await loadTasks();
  }, $('#task-error'));
});
['#f-search', '#f-status', '#f-priority'].forEach((s) => $(s).addEventListener('input', renderTasks));

// ---------- Relatórios ----------
function chart(container, values) {
  const max = Math.max(1, ...Object.values(values));
  container.replaceChildren(...Object.entries(values).map(([key, value]) => {
    const row = el('div', 'bar');
    const track = el('div', 'track');
    const fill = el('div', `fill ${key}`);
    fill.style.width = `${(value / max) * 100}%`;
    track.append(fill);
    row.append(el('span', '', LABEL[key]), track, el('b', '', value));
    return row;
  }));
}

async function loadReport() {
  const month = $('#r-month').value;
  const r = await api(`/reports${month ? `?month=${month}` : ''}`);
  $('#r-period').textContent = month ? `Período: ${month.split('-').reverse().join('/')}` : 'Período: todas as tarefas';
  $('#r-total').textContent = r.total;
  $('#r-done').textContent = r.done;
  $('#r-late').textContent = r.overdue;
  $('#r-rate').textContent = `${r.completion}%`;
  chart($('#chart-priority'), r.byPriority);
  chart($('#chart-status'), r.byStatus);
}

function showView(view) {
  $('#view-tasks').hidden = view !== 'tasks';
  $('#view-reports').hidden = view !== 'reports';
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === view));
  if (view === 'reports') safely(loadReport);
}
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
$('#r-month').addEventListener('change', () => safely(loadReport));
$('#r-all').addEventListener('click', () => { $('#r-month').value = ''; safely(loadReport); });
$('#r-print').addEventListener('click', () => window.print());

// ---------- Início: já existe sessão? ----------
api('/auth/me').then(showApp).catch(showLanding);
