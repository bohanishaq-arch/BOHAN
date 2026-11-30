import { authenticate, hashPin, requirePermission } from '../auth.js';
import { employeeInput, employeeUpdate, pinInput } from '../validation.js';
import { parse, HttpError, notFound } from '../http.js';
import { withTransaction } from '../db.js';
import { writeAudit } from '../audit.js';

const EMPLOYEE_SELECT = `
  SELECT e.id, e.employee_no, e.full_name, e.position, e.username, e.is_active,
         e.pin_changed_at, e.created_at, r.code AS role_code, r.label AS role_label
  FROM employees e JOIN roles r ON r.id = e.role_id`;

export default async function employeeRoutes(app, { pool }) {
  const guard = [authenticate(pool), requirePermission('employee.manage')];

  app.get('/api/roles', { preHandler: guard }, async () => {
    const { rows } = await pool.query('SELECT code, label FROM roles ORDER BY label');
    return { roles: rows };
  });

  app.get('/api/employees', { preHandler: guard }, async () => {
    const { rows } = await pool.query(`${EMPLOYEE_SELECT} ORDER BY e.employee_no`);
    return { employees: rows };
  });

  app.post('/api/employees', { preHandler: guard }, async (request, reply) => {
    const input = parse(employeeInput, request.body);
    const pinHash = await hashPin(input.pin);
    const employee = await withTransaction(pool, async (client) => {
      const { rows: [role] } = await client.query('SELECT id FROM roles WHERE code = $1', [input.role_code]);
      if (!role) throw new HttpError(400, 'Rôle inconnu.', { role_code: 'Rôle inconnu.' });
      const { rows: [created] } = await client.query(
        `INSERT INTO employees (employee_no, full_name, position, username, role_id, pin_hash, pin_changed_at)
         VALUES ($1, $2, $3, $4, $5, $6, now()) RETURNING id`,
        [input.employee_no, input.full_name, input.position, input.username, role.id, pinHash],
      );
      await writeAudit(client, {
        employeeId: request.user.id, action: 'employee.create', entityType: 'employee', entityId: created.id,
        after: { employee_no: input.employee_no, full_name: input.full_name, role_code: input.role_code },
      });
      return created;
    });
    const { rows: [row] } = await pool.query(`${EMPLOYEE_SELECT} WHERE e.id = $1`, [employee.id]);
    return reply.code(201).send({ employee: row });
  });

  app.patch('/api/employees/:id', { preHandler: guard }, async (request) => {
    const input = parse(employeeUpdate, request.body);
    const employee = await withTransaction(pool, async (client) => {
      const { rows: [before] } = await client.query(`${EMPLOYEE_SELECT} WHERE e.id = $1 FOR UPDATE OF e`, [request.params.id]);
      if (!before) throw notFound('Employé introuvable.');
      if (before.id === request.user.id && input.is_active === false) {
        throw new HttpError(400, 'Vous ne pouvez pas désactiver votre propre compte.');
      }
      let roleId = null;
      if (input.role_code) {
        const { rows: [role] } = await client.query('SELECT id FROM roles WHERE code = $1', [input.role_code]);
        if (!role) throw new HttpError(400, 'Rôle inconnu.', { role_code: 'Rôle inconnu.' });
        roleId = role.id;
      }
      await client.query(
        `UPDATE employees SET
           full_name = COALESCE($2, full_name),
           position = CASE WHEN $3::boolean THEN $4 ELSE position END,
           role_id = COALESCE($5, role_id),
           is_active = COALESCE($6, is_active),
           updated_at = now()
         WHERE id = $1`,
        [before.id, input.full_name ?? null, input.position !== undefined, input.position ?? null, roleId, input.is_active ?? null],
      );
      const { rows: [after] } = await client.query(`${EMPLOYEE_SELECT} WHERE e.id = $1`, [before.id]);
      await writeAudit(client, {
        employeeId: request.user.id, action: 'employee.update', entityType: 'employee', entityId: before.id,
        before: { full_name: before.full_name, position: before.position, role_code: before.role_code, is_active: before.is_active },
        after: { full_name: after.full_name, position: after.position, role_code: after.role_code, is_active: after.is_active },
      });
      return after;
    });
    return { employee };
  });

  app.post('/api/employees/:id/pin', { preHandler: guard }, async (request) => {
    const { pin } = parse(pinInput, request.body);
    const pinHash = await hashPin(pin);
    await withTransaction(pool, async (client) => {
      const { rowCount, rows: [target] } = await client.query('SELECT id FROM employees WHERE id = $1 FOR UPDATE', [request.params.id]);
      if (!rowCount) throw notFound('Employé introuvable.');
      await client.query(
        `UPDATE employees SET pin_hash = $2, pin_changed_at = now(), failed_pin_attempts = 0, locked_until = NULL WHERE id = $1`,
        [target.id, pinHash],
      );
      // Le NIP lui-même n'est jamais journalisé.
      await writeAudit(client, {
        employeeId: request.user.id, action: 'employee.pin_reset', entityType: 'employee', entityId: target.id,
      });
    });
    return { ok: true };
  });
}
