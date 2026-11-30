import { z } from 'zod';
import { createSession, LOCK_AFTER_FAILURES, LOCK_MINUTES, publicUser, sha256, verifyPin, authenticate } from '../auth.js';
import { parse, HttpError } from '../http.js';
import { withTransaction } from '../db.js';

const loginInput = z.object({
  employee_no: z.string().trim().min(1, 'Numéro d\'employé requis.'),
  pin: z.string().min(1, 'NIP requis.'),
});

export default async function authRoutes(app, { pool }) {
  app.post('/api/auth/login', async (request) => {
    const { employee_no, pin } = parse(loginInput, request.body);
    const invalid = new HttpError(401, 'Numéro d\'employé ou NIP incorrect.');

    const { rows } = await pool.query(
      `SELECT e.*, r.code AS role_code FROM employees e JOIN roles r ON r.id = e.role_id
       WHERE e.employee_no = $1`,
      [employee_no.toUpperCase()],
    );
    const employee = rows[0];
    if (!employee || !employee.is_active) throw invalid;

    if (employee.locked_until && new Date(employee.locked_until) > new Date()) {
      throw new HttpError(423, `Compte verrouillé après plusieurs échecs. Réessayez dans ${LOCK_MINUTES} minutes.`);
    }

    const ok = await verifyPin(pin, employee.pin_hash);
    if (!ok) {
      await pool.query(
        `UPDATE employees SET
           failed_pin_attempts = CASE WHEN failed_pin_attempts + 1 >= $2 THEN 0 ELSE failed_pin_attempts + 1 END,
           locked_until = CASE WHEN failed_pin_attempts + 1 >= $2 THEN now() + make_interval(mins => $3) ELSE locked_until END
         WHERE id = $1`,
        [employee.id, LOCK_AFTER_FAILURES, LOCK_MINUTES],
      );
      throw invalid;
    }

    const token = await withTransaction(pool, async (client) => {
      await client.query('UPDATE employees SET failed_pin_attempts = 0, locked_until = NULL WHERE id = $1', [employee.id]);
      return createSession(client, employee.id);
    });

    const { rows: [user] } = await pool.query(
      `SELECT e.id, e.employee_no, e.full_name, e.position, r.code AS role_code,
              COALESCE(array_agg(rp.permission_code) FILTER (WHERE rp.permission_code IS NOT NULL), '{}') AS permissions
       FROM employees e JOIN roles r ON r.id = e.role_id
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       WHERE e.id = $1 GROUP BY e.id, r.code`,
      [employee.id],
    );
    user.permissions = new Set(user.permissions);
    return { token, user: publicUser(user) };
  });

  app.post('/api/auth/logout', { preHandler: authenticate(pool) }, async (request) => {
    await pool.query('DELETE FROM employee_sessions WHERE token_hash = $1', [sha256(request.token)]);
    return { ok: true };
  });

  app.get('/api/auth/me', { preHandler: authenticate(pool) }, async (request) => ({
    user: publicUser(request.user),
  }));
}
