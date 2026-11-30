import { authenticate, requirePermission } from '../auth.js';
import { customerInput, vehicleInput, normalizePhone } from '../validation.js';
import { parse, HttpError, notFound } from '../http.js';
import { withTransaction } from '../db.js';
import { writeAudit } from '../audit.js';
import { nextCustomerCode } from '../numbering.js';

const CUSTOMER_LIST_SQL = `
  SELECT c.id, c.customer_code, c.kind, c.first_name, c.last_name, c.company_name, c.email,
         c.city, c.is_archived,
         (SELECT number FROM customer_phones p WHERE p.customer_id = c.id ORDER BY p.is_primary DESC, p.label LIMIT 1) AS phone,
         (SELECT count(*)::int FROM vehicles v WHERE v.customer_id = c.id AND NOT v.is_archived) AS vehicle_count
  FROM customers c`;

const displayName = (c) => (c.kind === 'company' ? c.company_name : `${c.first_name ?? ''} ${c.last_name ?? ''}`.trim());

/** Recherche : nom, compagnie, code client, téléphone (chiffres ou 4 derniers), courriel, plaque, VIN. */
function buildSearch(q) {
  const term = String(q || '').trim();
  if (!term) return { where: '', params: [] };
  const digits = term.replace(/\D/g, '');
  const like = `%${term.replace(/[%_]/g, '\\$&')}%`;
  const params = [like];
  let phoneClause = '';
  if (digits.length >= 4) {
    params.push(`%${digits}%`);
    phoneClause = `OR EXISTS (SELECT 1 FROM customer_phones p WHERE p.customer_id = c.id AND p.number LIKE $${params.length})`;
  }
  return {
    where: `AND (c.first_name ILIKE $1 OR c.last_name ILIKE $1 OR c.company_name ILIKE $1
       OR c.customer_code ILIKE $1 OR c.email ILIKE $1
       OR EXISTS (SELECT 1 FROM vehicles v WHERE v.customer_id = c.id AND (v.plate ILIKE $1 OR v.vin ILIKE $1))
       ${phoneClause})`,
    params,
  };
}

async function replacePhones(client, customerId, phones) {
  await client.query('DELETE FROM customer_phones WHERE customer_id = $1', [customerId]);
  const primaryIndex = Math.max(0, phones.findIndex((p) => p.is_primary));
  for (let i = 0; i < phones.length; i++) {
    await client.query(
      `INSERT INTO customer_phones (customer_id, label, number, is_primary) VALUES ($1, $2, $3, $4)`,
      [customerId, phones[i].label, normalizePhone(phones[i].number), i === primaryIndex],
    );
  }
}

async function loadCustomer(pool, id) {
  const { rows: [customer] } = await pool.query(
    `SELECT c.*, la.points_balance, la.level AS loyalty_level, la.lifetime_spend
     FROM customers c LEFT JOIN loyalty_accounts la ON la.customer_id = c.id WHERE c.id = $1`,
    [id],
  );
  if (!customer) throw notFound('Client introuvable.');
  const [{ rows: phones }, { rows: vehicles }, { rows: workOrders }, { rows: invoices }] = await Promise.all([
    pool.query('SELECT label, number, is_primary FROM customer_phones WHERE customer_id = $1 ORDER BY is_primary DESC, label', [id]),
    pool.query('SELECT * FROM vehicles WHERE customer_id = $1 ORDER BY is_archived, make, model', [id]),
    pool.query(`SELECT w.id, w.number, w.status, w.opened_at, v.make, v.model, v.model_year
                FROM work_orders w JOIN vehicles v ON v.id = w.vehicle_id
                WHERE w.customer_id = $1 ORDER BY w.opened_at DESC`, [id]),
    pool.query(`SELECT i.id, i.number, i.status, i.total, i.balance_due, i.issued_at
                FROM invoices i WHERE i.customer_id = $1 AND i.status <> 'draft' ORDER BY i.issued_at DESC NULLS LAST`, [id]),
  ]);
  return {
    ...customer,
    display_name: displayName(customer),
    phones,
    vehicles,
    work_orders: workOrders,
    invoices,
    points_balance: Number(customer.points_balance ?? 0),
    loyalty_level: customer.loyalty_level ?? 'silver',
  };
}

export default async function customerRoutes(app, { pool }) {
  const read = [authenticate(pool)];
  const write = [authenticate(pool), requirePermission('customer.manage')];

  app.get('/api/customers', { preHandler: read }, async (request) => {
    const { q = '', archived = 'false', limit = '100' } = request.query;
    const search = buildSearch(q);
    const showArchived = archived === 'true';
    // Paramètres : $1 = recherche (si présente) ; on ajoute archived puis limit à la fin
    const params = [...search.params];
    params.push(showArchived);
    const archivedParam = params.length;
    params.push(Math.min(Number(limit) || 100, 500));
    const { rows } = await pool.query(
      `${CUSTOMER_LIST_SQL}
       WHERE c.is_archived = $${archivedParam} ${search.where}
       ORDER BY c.last_name NULLS LAST, c.company_name NULLS LAST, c.first_name
       LIMIT $${params.length}`,
      params,
    );
    return { customers: rows.map((c) => ({ ...c, display_name: displayName(c) })) };
  });

  app.post('/api/customers', { preHandler: write }, async (request, reply) => {
    const input = parse(customerInput, request.body);
    const customer = await withTransaction(pool, async (client) => {
      const code = await nextCustomerCode(client, input.kind === 'company' ? input.company_name : input.last_name);
      const { rows: [created] } = await client.query(
        `INSERT INTO customers (customer_code, kind, gender, first_name, last_name, company_name, email,
           address_line, city, province, postal_code, language, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
        [code, input.kind, input.gender, input.first_name, input.last_name, input.company_name, input.email,
          input.address_line, input.city, input.province, input.postal_code, input.language, input.notes],
      );
      await replacePhones(client, created.id, input.phones);
      await writeAudit(client, {
        employeeId: request.user.id, action: 'customer.create', entityType: 'customer', entityId: created.id,
        after: { customer_code: code, kind: input.kind },
      });
      return created;
    });
    return reply.code(201).send({ customer: await loadCustomer(pool, customer.id) });
  });

  app.get('/api/customers/:id', { preHandler: read }, async (request) => ({
    customer: await loadCustomer(pool, request.params.id),
  }));

  app.put('/api/customers/:id', { preHandler: write }, async (request) => {
    const input = parse(customerInput, request.body);
    await withTransaction(pool, async (client) => {
      const { rows: [before] } = await client.query('SELECT * FROM customers WHERE id = $1 FOR UPDATE', [request.params.id]);
      if (!before) throw notFound('Client introuvable.');
      await client.query(
        `UPDATE customers SET kind=$2, gender=$3, first_name=$4, last_name=$5, company_name=$6, email=$7,
           address_line=$8, city=$9, province=$10, postal_code=$11, language=$12, notes=$13, updated_at=now()
         WHERE id=$1`,
        [before.id, input.kind, input.gender, input.first_name, input.last_name, input.company_name, input.email,
          input.address_line, input.city, input.province, input.postal_code, input.language, input.notes],
      );
      await replacePhones(client, before.id, input.phones);
      await writeAudit(client, {
        employeeId: request.user.id, action: 'customer.update', entityType: 'customer', entityId: before.id,
        before: { first_name: before.first_name, last_name: before.last_name, company_name: before.company_name, email: before.email },
        after: { first_name: input.first_name, last_name: input.last_name, company_name: input.company_name, email: input.email },
      });
    });
    return { customer: await loadCustomer(pool, request.params.id) };
  });

  app.post('/api/customers/:id/archive', { preHandler: [authenticate(pool), requirePermission('customer.archive')] }, async (request) => {
    const archive = request.body?.archived !== false;
    await withTransaction(pool, async (client) => {
      const { rowCount } = await client.query(
        `UPDATE customers SET is_archived = $2, archived_at = CASE WHEN $2 THEN now() ELSE NULL END, updated_at = now() WHERE id = $1`,
        [request.params.id, archive],
      );
      if (!rowCount) throw notFound('Client introuvable.');
      await writeAudit(client, {
        employeeId: request.user.id, action: archive ? 'customer.archive' : 'customer.restore',
        entityType: 'customer', entityId: request.params.id,
      });
    });
    return { customer: await loadCustomer(pool, request.params.id) };
  });

  app.post('/api/customers/:id/vehicles', { preHandler: write }, async (request, reply) => {
    const input = parse(vehicleInput, request.body);
    const vehicle = await withTransaction(pool, async (client) => {
      const { rowCount } = await client.query('SELECT 1 FROM customers WHERE id = $1 FOR SHARE', [request.params.id]);
      if (!rowCount) throw notFound('Client introuvable.');
      const { rows: [created] } = await client.query(
        `INSERT INTO vehicles (customer_id, make, model, model_year, color, vin, plate, mileage, engine, fuel_type)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [request.params.id, input.make, input.model, input.model_year, input.color, input.vin, input.plate,
          input.mileage, input.engine, input.fuel_type],
      );
      await writeAudit(client, {
        employeeId: request.user.id, action: 'vehicle.create', entityType: 'vehicle', entityId: created.id,
        after: { customer_id: request.params.id, make: input.make, model: input.model, plate: input.plate },
      });
      return created;
    });
    return reply.code(201).send({ vehicle });
  });

  app.put('/api/vehicles/:id', { preHandler: write }, async (request) => {
    const input = parse(vehicleInput, request.body);
    const vehicle = await withTransaction(pool, async (client) => {
      const { rows: [before] } = await client.query('SELECT * FROM vehicles WHERE id = $1 FOR UPDATE', [request.params.id]);
      if (!before) throw notFound('Véhicule introuvable.');
      if (Number(input.mileage ?? 0) < Number(before.mileage ?? 0)) {
        throw new HttpError(400, 'Le kilométrage ne peut pas diminuer.', { mileage: 'Le kilométrage ne peut pas diminuer.' });
      }
      const { rows: [after] } = await client.query(
        `UPDATE vehicles SET make=$2, model=$3, model_year=$4, color=$5, vin=$6, plate=$7, mileage=$8,
           engine=$9, fuel_type=$10, updated_at=now()
         WHERE id=$1 RETURNING *`,
        [before.id, input.make, input.model, input.model_year, input.color, input.vin, input.plate,
          input.mileage, input.engine, input.fuel_type],
      );
      await writeAudit(client, {
        employeeId: request.user.id, action: 'vehicle.update', entityType: 'vehicle', entityId: before.id,
        before: { make: before.make, model: before.model, plate: before.plate, mileage: before.mileage },
        after: { make: after.make, model: after.model, plate: after.plate, mileage: after.mileage },
      });
      return after;
    });
    return { vehicle };
  });
}
