import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../api/app.js';
import { createDb } from '../db.js';

let db, server, base;
before(async () => {
  db = await createDb({ url: process.env.TEST_DATABASE_URL, dataDir: './test-data' });
  server = createApp(db).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await db?.close?.();
});

const stamp = Date.now();
function client() {
  let cookie = '';
  return async (path, method = 'GET', body, csrf = true) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', cookie, ...(csrf ? { 'X-Requested-With': 'taskflow' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, body: res.status === 204 ? null : await res.json(), set };
  };
}
const person = (name) => ({ name, email: `${name}-${stamp}@example.test`, password: 'senha-forte-123' });
const a = client();
const b = client();
let taskId;

test('health check responde', async () => {
  const r = await fetch(base + '/health');
  assert.equal(r.status, 200);
  assert.equal((await r.json()).status, 'ok');
});

test('cadastro cria sessão com cookie protegido', async () => {
  const r = await a('/auth/register', 'POST', person('ana'));
  assert.equal(r.status, 201);
  assert.match(r.set, /HttpOnly/i);
  assert.match(r.set, /SameSite=Strict/i);
  assert.equal((await b('/auth/register', 'POST', person('bia'))).status, 201);
  assert.equal((await client()('/auth/register', 'POST', person('ana'))).status, 409);
});

test('login rejeita senha incorreta e entradas maliciosas', async () => {
  const c = client();
  assert.equal((await c('/auth/login', 'POST', { email: person('ana').email, password: 'incorreta' })).status, 401);
  assert.equal((await c('/auth/login', 'POST', { email: "' OR 1=1 --", password: "' OR '1'='1" })).status, 401);
  assert.equal((await c('/auth/login', 'POST', person('ana'))).status, 200);
});

test('rotas protegidas exigem login e cabeçalho CSRF', async () => {
  assert.equal((await client()('/tasks')).status, 401);
  assert.equal((await a('/tasks', 'POST', { title: 'teste' }, false)).status, 403);
});

test('cria, valida e lista tarefas', async () => {
  const title = "texto'); SELECT pg_sleep(1);--";
  const r = await a('/tasks', 'POST', { title, priority: 'alta', dueDate: '2020-01-10' });
  assert.equal(r.status, 201);
  assert.equal(r.body.title, title);
  taskId = r.body.id;
  assert.equal((await a('/tasks', 'POST', { title: '' })).status, 400);
  assert.equal((await a('/tasks', 'POST', { title: 'x', dueDate: '2026-02-30' })).status, 400);
  assert.equal((await a('/tasks')).body.length, 1);
});

test('usuários não acessam tarefas de outras contas', async () => {
  assert.deepEqual((await b('/tasks')).body, []);
  assert.equal((await b(`/tasks/${taskId}`, 'PUT', { title: 'alterada' })).status, 404);
  assert.equal((await b(`/tasks/${taskId}`, 'DELETE')).status, 404);
  assert.equal((await b('/reports')).body.total, 0);
});

test('RLS impede leitura sem identidade correta', async () => {
  const stranger = '00000000-0000-0000-0000-000000000000';
  assert.deepEqual(await db.asUser(stranger, (q) => q('SELECT * FROM tasks')), []);
});

test('relatórios filtram por mês e calculam conclusão', async () => {
  let r = (await a('/reports?month=2020-01')).body;
  assert.deepEqual([r.total, r.overdue, r.completion], [1, 1, 0]);
  await a(`/tasks/${taskId}`, 'PUT', { title: 'finalizada', priority: 'alta', status: 'concluida', dueDate: '2020-01-10' });
  r = (await a('/reports')).body;
  assert.deepEqual([r.total, r.overdue, r.completion], [1, 0, 100]);
  assert.equal((await a('/reports?month=2020-02')).body.total, 0);
  assert.equal((await a('/reports?month=abc')).status, 400);
});

test('logout encerra a sessão', async () => {
  assert.equal((await a('/auth/logout', 'POST')).status, 204);
  assert.equal((await a('/tasks')).status, 401);
});
