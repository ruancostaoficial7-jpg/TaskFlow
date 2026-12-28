import { createApp } from './app.js';
import { createDb } from '../db.js';

const production = process.env.NODE_ENV === 'production';
const url = process.env.DATABASE_URL;
if (production && !url) throw new Error('Defina DATABASE_URL em produção.');

const db = await createDb({ url, dataDir: process.env.DATA_DIR ?? './data' });
const port = Number(process.env.PORT ?? 3000);
const app = createApp(db, { production });
const server = app.listen(port, '0.0.0.0', () => console.log(`TaskFlow ativo na porta ${port}`));

async function shutdown() {
  server.close(async () => {
    try { await db.close?.(); } finally { process.exit(0); }
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
