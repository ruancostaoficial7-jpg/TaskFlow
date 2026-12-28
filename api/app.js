import express from 'express';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { authRoutes } from '../auth.js';
import { taskRoutes } from '../tasks.js';
import { reportRoutes } from '../reports.js';

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(here, '../public');

export function createApp(db, { production = process.env.NODE_ENV === 'production' } = {}) {
  const app = express();
  if (production) app.set('trust proxy', 1);

  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
    if (production) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });
  app.use(express.json({ limit: '20kb', strict: true }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
        req.get('X-Requested-With') !== 'taskflow') {
      return res.status(403).json({ error: 'Requisição não autorizada.' });
    }
    next();
  });

  const { router: auth, requireUser } = authRoutes(db, { secureCookie: production });
  app.use('/api/auth', auth);
  app.use('/api/tasks', requireUser, taskRoutes(db));
  app.use('/api/reports', requireUser, reportRoutes(db));

  app.get('/termos', (_req, res) => res.sendFile(resolve(publicDir, 'termos.html')));
  app.get('/privacidade', (_req, res) => res.sendFile(resolve(publicDir, 'privacidade.html')));
  app.use(express.static(publicDir, { index: 'index.html', dotfiles: 'deny', maxAge: production ? '1h' : 0 }));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota da API não encontrada.' }));
  app.use((err, _req, res, _next) => {
    console.error('Erro na aplicação:', err?.message ?? err);
    if (res.headersSent) return;
    res.status(err?.status === 400 ? 400 : 500).json({
      error: err?.status === 400 ? 'Dados da requisição inválidos.' : 'Erro interno. Tente novamente.',
    });
  });
  return app;
}
