import { createApp } from './app.js';
import { createDb } from './db.js';

const production = process.env.NODE_ENV === 'production';
const url = process.env.DATABASE_URL;
if (production && !url) throw new Error('Defina DATABASE_URL em produção.');

const db = await createDb({ url, dataDir: process.env.DATA_DIR ?? './data' });
const port = process.env.PORT ?? 3000;
createApp(db, { production }).listen(port, () => console.log(`TaskFlow em http://localhost:${port}`));
