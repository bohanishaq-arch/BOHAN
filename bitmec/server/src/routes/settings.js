import { authenticate, requirePermission } from '../auth.js';
import { garageSettingsInput } from '../validation.js';
import { parse } from '../http.js';
import { withTransaction } from '../db.js';
import { writeAudit } from '../audit.js';

const SETTINGS_COLUMNS = [
  'name', 'address_line', 'city', 'province', 'postal_code', 'phone', 'email',
  'tps_number', 'tvq_number', 'tps_rate', 'tvq_rate', 'slot_minutes', 'vehicles_per_slot',
  'loyalty_enabled', 'loyalty_rate_pct',
];

export default async function settingsRoutes(app, { pool }) {
  const auth = authenticate(pool);

  app.get('/api/settings', { preHandler: auth }, async () => {
    const { rows } = await pool.query(
      `SELECT ${SETTINGS_COLUMNS.join(', ')}, currency FROM garages WHERE id = 1`,
    );
    return { settings: rows[0] };
  });

  app.put('/api/settings', { preHandler: [auth, requirePermission('settings.manage')] }, async (request) => {
    const input = parse(garageSettingsInput, request.body);
    const settings = await withTransaction(pool, async (client) => {
      const { rows: [before] } = await client.query(`SELECT ${SETTINGS_COLUMNS.join(', ')} FROM garages WHERE id = 1 FOR UPDATE`);
      const values = SETTINGS_COLUMNS.map((c) => input[c] ?? null);
      const setClause = SETTINGS_COLUMNS.map((c, i) => `${c} = $${i + 1}`).join(', ');
      const { rows: [after] } = await client.query(
        `UPDATE garages SET ${setClause}, updated_at = now() WHERE id = 1 RETURNING ${SETTINGS_COLUMNS.join(', ')}`,
        values,
      );
      await writeAudit(client, {
        employeeId: request.user.id, action: 'settings.update', entityType: 'garage', entityId: null,
        before, after,
      });
      return after;
    });
    return { settings };
  });
}
