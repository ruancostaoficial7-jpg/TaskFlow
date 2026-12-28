import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { Router } from 'express';

const scryptAsync = promisify(scrypt);
const SESSION_DAYS = 7;
const sha256 = (v) => createHash('sha256').update(v).digest('hex');

async function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const key = await scryptAsync(password, salt, 64);
  return `${salt}:${key.toString('hex')}`;
}

async function checkPassword(password, stored) {
  const [salt] = stored.split(':');
  const candidate = await hashPassword(password, salt);
  return timingSafeEqual(Buffer.from(candidate), Buffer.from(stored));
}

// Usado quando o e-mail não existe, para a resposta demorar o mesmo tempo.
const DUMMY_HASH = await hashPassword(randomBytes(16).toString('hex'));

// Limite de tentativas em memória: 10 a cada 15 minutos por IP.
function rateLimit(max = 10, windowMs = 15 * 60 * 1000) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    for (const [ip, h] of hits) if (h.reset < now) hits.delete(ip);
    const h = hits.get(req.ip) ?? { count: 0, reset: now + windowMs };
    hits.set(req.ip, h);
    if (++h.count > max) return res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos.' });
    next();
  };
}

const readToken = (req) => /(?:^|;\s*)tf_session=([a-f0-9]{64})/.exec(req.headers.cookie ?? '')?.[1];

export function authRoutes(db, { secureCookie }) {
  const router = Router();
  const limiter = rateLimit();
  const cookie = { httpOnly: true, sameSite: 'strict', secure: secureCookie, path: '/' };

  async function startSession(res, userId) {
    const token = randomBytes(32).toString('hex');
    await db.query('DELETE FROM sessions WHERE expires_at < now()');
    await db.query(
      `INSERT INTO sessions (token_hash, user_id, expires_at)
       VALUES ($1, $2, now() + make_interval(days => $3))`,
      [sha256(token), userId, SESSION_DAYS],
    );
    res.cookie('tf_session', token, { ...cookie, maxAge: SESSION_DAYS * 864e5 });
  }

  async function requireUser(req, res, next) {
    const token = readToken(req);
    const [user] = token
      ? await db.query(
          `SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
           WHERE s.token_hash = $1 AND s.expires_at > now()`,
          [sha256(token)],
        )
      : [];
    if (!user) return res.status(401).json({ error: 'Faça login para continuar.' });
    req.user = user;
    next();
  }

  router.post('/register', limiter, async (req, res) => {
    const name = String(req.body?.name ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    if (name.length < 2 || name.length > 60) return res.status(400).json({ error: 'Informe seu nome (2 a 60 letras).' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return res.status(400).json({ error: 'E-mail inválido.' });
    if (password.length < 8 || password.length > 128) return res.status(400).json({ error: 'A senha precisa ter de 8 a 128 caracteres.' });

    const [user] = await db.query(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING RETURNING id, name, email`,
      [name, email, await hashPassword(password)],
    );
    if (!user) return res.status(409).json({ error: 'Este e-mail já está cadastrado.' });
    await startSession(res, user.id);
    res.status(201).json(user);
  });

  router.post('/login', limiter, async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '').slice(0, 128);
    const [user] = await db.query('SELECT * FROM users WHERE email = $1', [email]);
    const ok = await checkPassword(password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !ok) return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
    await startSession(res, user.id);
    res.json({ id: user.id, name: user.name, email: user.email });
  });

  router.post('/logout', async (req, res) => {
    const token = readToken(req);
    if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
    res.clearCookie('tf_session', cookie).status(204).end();
  });

  router.get('/me', requireUser, (req, res) => res.json(req.user));

  return { router, requireUser };
}
