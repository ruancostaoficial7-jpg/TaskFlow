import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../api/app.js';
import { createDb } from '../api/db.js';

let db, server, base;
before(async () => {
  db = await createDb({ url: process.env.TEST_DATABASE_URL });
  server = createApp(db).listen(0);
  base = `http://localhost:${server.address().port}/api`;
});
after(async () => { server.close(); await db.close(); });

const run = Date.now();
function client() {
  let cookie = '';
  return async (path, method = 'GET', body, csrf = true) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', cookie, ...(csrf && { 'X-Requested-With': 'taskflow' }) },
      body: body && JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, body: res.status === 204 ? null : await res.json(), set };
  };
}
const user = (who) => ({ name: who, email: `${who}-${run}@exemplo.com`, password: 'senha-bem-segura' });
const ana = client();
const bia = client();
let taskId;

test('cadastro cria sessão com cookie protegido', async () => {
  const res = await ana('/auth/register', 'POST', user('ana'));
  assert.equal(res.status, 201);
  assert.match(res.set, /HttpOnly/);
  assert.match(res.set, /SameSite=Strict/);
  assert.equal((await bia('/auth/register', 'POST', user('bia'))).status, 201);
  assert.equal((await client()('/auth/register', 'POST', user('ana'))).status, 409);
});

test('login recusa senha errada e SQL injection', async () => {
  const c = client();
  assert.equal((await c('/auth/login', 'POST', { email: user('ana').email, password: 'errada123' })).status, 401);
  assert.equal((await c('/auth/login', 'POST', { email: "' OR 1=1 --", password: "' OR '1'='1" })).status, 401);
  assert.equal((await c('/auth/login', 'POST', user('ana'))).status, 200);
});

test('rotas exigem login e cabeçalho anti-CSRF', async () => {
  assert.equal((await client()('/tasks')).status, 401);
  assert.equal((await ana('/tasks', 'POST', { title: 'x' }, false)).status, 403);
});

test('cria, valida e conclui tarefas', async () => {
  const title = "Robert'); DROP TABLE tasks;--";
  const res = await ana('/tasks', 'POST', { title, priority: 'alta', dueDate: '2020-01-10' });
  assert.equal(res.status, 201);
  assert.equal(res.body.title, title);
  taskId = res.body.id;
  assert.equal((await ana('/tasks', 'POST', { title: '' })).status, 400);
  assert.equal((await ana('/tasks', 'POST', { title: 'x', dueDate: '2026-02-30' })).status, 400);
  assert.equal((await ana('/tasks')).body.length, 1);
});

test('um usuário não vê nem altera tarefas de outro', async () => {
  assert.deepEqual((await bia('/tasks')).body, []);
  assert.equal((await bia(`/tasks/${taskId}`, 'PUT', { title: 'invadido' })).status, 404);
  assert.equal((await bia(`/tasks/${taskId}`, 'DELETE')).status, 404);
  assert.equal((await bia('/reports')).body.total, 0);
});

test('o banco bloqueia sozinho (RLS), mesmo sem WHERE', async () => {
  const stranger = '00000000-0000-0000-0000-000000000000';
  assert.deepEqual(await db.asUser(stranger, (q) => q('SELECT * FROM tasks')), []);
});

test('relatório conta atrasadas, filtra por mês e calcula conclusão', async () => {
  let r = (await ana('/reports?month=2020-01')).body;
  assert.deepEqual([r.total, r.overdue, r.completion], [1, 1, 0]);
  await ana(`/tasks/${taskId}`, 'PUT', { title: 'feito', priority: 'alta', status: 'concluida', dueDate: '2020-01-10' });
  r = (await ana('/reports')).body;
  assert.deepEqual([r.total, r.overdue, r.completion], [1, 0, 100]);
  assert.equal((await ana('/reports?month=2020-02')).body.total, 0);
  assert.equal((await ana('/reports?month=abc')).status, 400);
});

test('logout encerra a sessão', async () => {
  assert.equal((await ana('/auth/logout', 'POST')).status, 204);
  assert.equal((await ana('/tasks')).status, 401);
});
