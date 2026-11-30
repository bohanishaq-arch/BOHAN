/**
 * Données de TEST uniquement (client « Test Formation », employés de démonstration).
 * Refuse de tourner si NODE_ENV=production ou si la base ne se termine pas par "_dev" ou "_test".
 * Usage : DATABASE_URL=postgres://postgres@localhost:5432/bitmec_dev npm run seed:test
 */
import { createPool, withTransaction } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { hashPin } from '../src/auth.js';
import { nextCustomerCode } from '../src/numbering.js';
import { normalizePhone } from '../src/validation.js';

const url = process.env.DATABASE_URL || '';
const dbName = url.split('/').pop()?.split('?')[0] || '';
if (process.env.NODE_ENV === 'production') {
  console.error('Refus : les données de test ne vont jamais en production.');
  process.exit(1);
}
if (!/_(dev|test)$/.test(dbName)) {
  console.error(`Refus : la base "${dbName}" n'est pas une base de test ou de développement (_dev / _test).`);
  process.exit(1);
}

const pool = createPool();
await migrate(pool);

const EMPLOYEES = [
  { employee_no: 'E001', full_name: 'Test Propriétaire', username: 'test.owner', role: 'owner', pin: '1111' },
  { employee_no: 'E002', full_name: 'Test Aviseur', username: 'test.aviseur', role: 'service_advisor', pin: '2222' },
  { employee_no: 'E003', full_name: 'Test Technicien', username: 'test.tech', role: 'technician', pin: '3333' },
];

await withTransaction(pool, async (client) => {
  for (const e of EMPLOYEES) {
    const { rows: [role] } = await client.query('SELECT id FROM roles WHERE code = $1', [e.role]);
    await client.query(
      `INSERT INTO employees (employee_no, full_name, username, role_id, pin_hash, pin_changed_at)
       VALUES ($1,$2,$3,$4,$5, now()) ON CONFLICT (employee_no) DO NOTHING`,
      [e.employee_no, e.full_name, e.username, role.id, await hashPin(e.pin)],
    );
  }

  const { rowCount } = await client.query(`SELECT 1 FROM customers WHERE last_name = 'Formation' AND first_name = 'Test'`);
  if (rowCount === 0) {
    const code = await nextCustomerCode(client, 'Formation');
    const { rows: [c] } = await client.query(
      `INSERT INTO customers (customer_code, kind, gender, first_name, last_name, email, city, province, language)
       VALUES ($1, 'person', 'masculin', 'Test', 'Formation', 'test.formation@example.com', 'Montréal', 'QC', 'fr') RETURNING id`,
      [code],
    );
    await client.query(
      `INSERT INTO customer_phones (customer_id, label, number, is_primary) VALUES ($1, 'mobile', $2, true)`,
      [c.id, normalizePhone('514-555-0199')],
    );
    await client.query(
      `INSERT INTO vehicles (customer_id, make, model, model_year, color, vin, plate, mileage, fuel_type)
       VALUES ($1, 'Hyundai', 'Tucson', 2022, 'Bleu', 'KM8J3CA46NU123456', 'TST 123', 54250, 'essence')`,
      [c.id],
    );
  }
});

console.log('Données de test chargées (préfixe « Test »). Employés : E001 (NIP 1111), E002 (2222), E003 (3333).');
await pool.end();
