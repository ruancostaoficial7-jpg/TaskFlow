// Duas opções de banco:
//  - DATABASE_URL definida: PostgreSQL de verdade (produção).
//  - sem DATABASE_URL: PGlite, um PostgreSQL embutido, para rodar no PC sem instalar nada.
import { readFile } from 'node:fs/promises';

const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');

export async function createDb({ url, dataDir } = {}) {
  return url ? postgres(url) : embedded(dataDir);
}

async function postgres(connectionString) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString });
  await pool.query(schema);

  const { rows } = await pool.query(
    'SELECT rolsuper OR rolbypassrls AS unsafe FROM pg_roles WHERE rolname = current_user',
  );
  if (rows[0].unsafe) {
    await pool.end();
    throw new Error('Este usuário do banco ignora RLS. Use um usuário sem SUPERUSER e sem BYPASSRLS.');
  }

  return {
    query: async (sql, params) => (await pool.query(sql, params)).rows,
    // Executa fn numa transação em que o banco sabe quem é o usuário logado.
    async asUser(userId, fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
        const result = await fn(async (sql, params) => (await client.query(sql, params)).rows);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

async function embedded(dataDir) {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite(dataDir);
  await db.exec(schema);
  // O PGlite conecta como superusuário (que ignora RLS), então criamos um papel limitado.
  await db.exec(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'taskflow_app') THEN
        CREATE ROLE taskflow_app NOLOGIN;
      END IF;
    END $$;
    GRANT USAGE ON SCHEMA public TO taskflow_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON tasks TO taskflow_app;
  `);

  return {
    query: async (sql, params) => (await db.query(sql, params)).rows,
    asUser: (userId, fn) =>
      db.transaction(async (tx) => {
        await tx.exec('SET LOCAL ROLE taskflow_app');
        await tx.query("SELECT set_config('app.user_id', $1, true)", [userId]);
        return fn(async (sql, params) => (await tx.query(sql, params)).rows);
      }),
    close: () => db.close(),
  };
}
