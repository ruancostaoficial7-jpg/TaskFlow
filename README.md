# TaskFlow — Gestão de tarefas

Aplicação web com cadastro, login, tarefas com prioridade e prazo, e relatórios com exportação em PDF.

## Tecnologias
- Frontend: HTML, CSS e JavaScript puro (`public/`)
- API: Node.js + Express (`api/`)
- Banco: PostgreSQL com Row Level Security (localmente, PGlite, sem instalar nada)

## Rodar no computador
Precisa do Node.js 20 ou mais novo.

```bash
npm install
npm start
```

Abra http://localhost:3000. Os dados ficam na pasta `data/`.

```bash
npm test        # testes de login, isolamento entre usuários e relatórios
npm audit       # procura vulnerabilidades conhecidas nas dependências
```

## Publicar no Render
1. Envie o projeto para um repositório no GitHub.
2. No Render, crie um banco **PostgreSQL** (confira os limites e o prazo do plano gratuito).
3. Crie um **Web Service** ligado ao repositório:
   - Build command: `npm install`
   - Start command: `npm start`
   - Variáveis: `NODE_ENV=production` e `DATABASE_URL` (a "Internal Database URL" do banco)

As tabelas são criadas sozinhas na primeira inicialização.

## Segurança
| Risco | Proteção |
|---|---|
| Ver dados de outra pessoa | RLS na tabela de tarefas, forçado também para o dono da tabela |
| SQL injection | Todas as consultas usam parâmetros |
| XSS | Texto inserido com `textContent` e Content-Security-Policy |
| CSRF | Cookie `SameSite=Strict` e cabeçalho obrigatório |
| Roubo de senha | Hash `scrypt` com salt |
| Roubo de sessão | Cookie `HttpOnly`; no banco fica só o hash do token |
| Força bruta | Limite de tentativas de login e cadastro por IP |

O RLS cobre as tarefas. As tabelas de usuários e sessões são acessadas apenas pelo código de autenticação.

## O que ainda falta
Recuperação de senha, confirmação de e-mail e exclusão de conta pela própria pessoa.
