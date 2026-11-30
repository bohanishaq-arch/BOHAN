import { buildApp } from './app.js';
import { createPool } from './db.js';
import { migrate } from './migrate.js';

const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || '127.0.0.1';

const pool = createPool();
await migrate(pool);

const app = buildApp({ pool, logger: true });

const shutdown = async () => {
  await app.close();
  await pool.end();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await app.listen({ port, host });
