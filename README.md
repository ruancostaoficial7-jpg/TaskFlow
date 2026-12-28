# TaskFlow

<div align="center">

## 🚀 ACESSE O TASKFLOW

### [👉 ABRIR O SITE — taskflow-demo-ggdd.onrender.com](https://taskflow-demo-ggdd.onrender.com)

**Aplicação online:** https://taskflow-demo-ggdd.onrender.com

</div>

---

Aplicação web para organizar tarefas com conta individual, prioridades, prazos, filtros e relatórios.

## Tecnologias
- Frontend: HTML, CSS e JavaScript
- API: Node.js 20+ e Express
- Banco: PostgreSQL em produção; PGlite para desenvolvimento local
- Segurança: hash de senha com scrypt, sessão em cookie HttpOnly, proteção CSRF, consultas parametrizadas e Row Level Security nas tarefas.

## Executar localmente
```bash
npm install
npm start
``
Abra http://localhost:3000. Sem DATABASE_URL, o projeto usa PGlite e grava os dados em ./data.

## Testes
```bash
npm test
npm audit
``

## Deploy no Render
Crie um PostgreSQL e um Web Service ligado ao repositório:
- Build command: `npm install`
- Start command: `npm start`
- Runtime: Node
- Environment: `NODE_ENV=production`
- Environment: `DATABASE_URL` com a Internal Database URL do PostgreSQL.

O serviço precisa de um banco PostgreSQL persistente. O processo valida que o usuário do banco não tenha privilégios SUPERUSER nem BYPASSRLS, para que a política de isolamento das tarefas seja efetiva.

## Rotas
- `GET /api/health` — verificação de saúde
- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET/POST /api/tasks`, `PUT/DELETE /api/tasks/:id`
- `GET /api/reports?month=AAAA-MM`

## Limitações conhecidas
Recuperação de senha, confirmação de e-mail e exclusão de conta pelo usuário ainda não estão implementadas. Não use o projeto para armazenar informações confidenciais ou financeiras sensíveis.
