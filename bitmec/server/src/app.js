import Fastify from 'fastify';
import { errorHandler } from './http.js';
import authRoutes from './routes/auth.js';
import settingsRoutes from './routes/settings.js';
import employeeRoutes from './routes/employees.js';
import customerRoutes from './routes/customers.js';
import dashboardRoutes from './routes/dashboard.js';

/** Construit l'application HTTP. La base est injectée (pool pg), ce qui permet les tests. */
export function buildApp({ pool, logger = false }) {
  const app = Fastify({ logger, bodyLimit: 1024 * 1024 });
  app.setErrorHandler(errorHandler);

  app.get('/api/health', async () => {
    const { rows } = await pool.query('SELECT now() AS now');
    return { ok: true, database: 'ok', time: rows[0].now };
  });

  app.register(async (instance) => {
    await authRoutes(instance, { pool });
    await settingsRoutes(instance, { pool });
    await employeeRoutes(instance, { pool });
    await customerRoutes(instance, { pool });
    await dashboardRoutes(instance, { pool });
  });

  return app;
}
