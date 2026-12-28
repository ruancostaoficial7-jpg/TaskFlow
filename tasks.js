import { Router } from 'express';

const PRIORITIES = ['baixa', 'media', 'alta'];
const STATUSES = ['pendente', 'andamento', 'concluida'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLUMNS = `id, title, description, priority, status,
  to_char(due_date, 'YYYY-MM-DD') AS "dueDate"`;

function validDate(s) {
  if (!/^20\d\d-\d\d-\d\d$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
}

function parseTask(body = {}) {
  const task = {
    title: String(body.title ?? '').trim(),
    description: String(body.description ?? '').trim(),
    priority: body.priority ?? 'media',
    status: body.status ?? 'pendente',
    dueDate: body.dueDate || null,
  };
  if (!task.title || task.title.length > 120) return { error: 'O título precisa ter de 1 a 120 caracteres.' };
  if (task.description.length > 1000) return { error: 'A descrição passa de 1000 caracteres.' };
  if (!PRIORITIES.includes(task.priority)) return { error: 'Prioridade inválida.' };
  if (!STATUSES.includes(task.status)) return { error: 'Status inválido.' };
  if (task.dueDate && !validDate(task.dueDate)) return { error: 'Data inválida.' };
  return { task };
}

export function taskRoutes(db) {
  const router = Router();
  const values = (t) => [t.title, t.description, t.priority, t.status, t.dueDate];
  const notFound = (res) => res.status(404).json({ error: 'Tarefa não encontrada.' });

  router.get('/', async (req, res) => {
    const rows = await db.asUser(req.user.id, (q) =>
      q(`SELECT ${COLUMNS} FROM tasks
         ORDER BY status = 'concluida',
           CASE priority WHEN 'alta' THEN 1 WHEN 'media' THEN 2 ELSE 3 END,
           due_date NULLS LAST, created_at`),
    );
    res.json(rows);
  });

  router.post('/', async (req, res) => {
    const { task, error } = parseTask(req.body);
    if (error) return res.status(400).json({ error });
    const [row] = await db.asUser(req.user.id, (q) =>
      q(`INSERT INTO tasks (title, description, priority, status, due_date, user_id, completed_at)
         VALUES ($1, $2, $3, $4::text, $5, $6, CASE WHEN $4::text = 'concluida' THEN now() END)
         RETURNING ${COLUMNS}`, [...values(task), req.user.id]),
    );
    res.status(201).json(row);
  });

  router.put('/:id', async (req, res) => {
    if (!UUID.test(req.params.id)) return notFound(res);
    const { task, error } = parseTask(req.body);
    if (error) return res.status(400).json({ error });
    const [row] = await db.asUser(req.user.id, (q) =>
      q(`UPDATE tasks SET title = $1, description = $2, priority = $3, status = $4::text, due_date = $5,
           completed_at = CASE WHEN $4::text = 'concluida' THEN COALESCE(completed_at, now()) END
         WHERE id = $6 RETURNING ${COLUMNS}`, [...values(task), req.params.id]),
    );
    return row ? res.json(row) : notFound(res);
  });

  router.delete('/:id', async (req, res) => {
    if (!UUID.test(req.params.id)) return notFound(res);
    const [row] = await db.asUser(req.user.id, (q) =>
      q('DELETE FROM tasks WHERE id = $1 RETURNING id', [req.params.id]),
    );
    return row ? res.status(204).end() : notFound(res);
  });

  return router;
}
