import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createPool } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { buildApp } from '../src/app.js';
import { hashPin } from '../src/auth.js';
import { nextDocumentNumber } from '../src/numbering.js';

const url = process.env.DATABASE_URL || '';
if (!/_test$/.test(url.split('/').pop() || '')) {
  throw new Error('Les tests ne tournent que sur une base dont le nom se termine par _test.');
}

const pool = createPool(url);
const app = buildApp({ pool });

async function resetData() {
  await pool.query('TRUNCATE audit_logs, customers, employees CASCADE');
  await pool.query("UPDATE document_sequences SET next_value = 1");
  await pool.query("UPDATE garages SET tps_rate = 0.05, tvq_rate = 0.09975, name = 'Mon garage' WHERE id = 1");
}

async function createEmployee({ no, role, pin, username }) {
  const { rows: [r] } = await pool.query('SELECT id FROM roles WHERE code = $1', [role]);
  await pool.query(
    `INSERT INTO employees (employee_no, full_name, username, role_id, pin_hash, pin_changed_at)
     VALUES ($1, $2, $3, $4, $5, now())`,
    [no, `Employé ${no}`, username, r.id, await hashPin(pin)],
  );
}

async function login(no, pin) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { employee_no: no, pin } });
  return res;
}

async function tokenFor(no, pin) {
  const res = await login(no, pin);
  assert.equal(res.statusCode, 200, `connexion ${no} échouée : ${res.body}`);
  return res.json().token;
}

const auth = (token) => ({ authorization: `Bearer ${token}` });

before(async () => {
  await migrate(pool);
});

after(async () => {
  await app.close();
  await pool.end();
});

beforeEach(async () => {
  await resetData();
  await createEmployee({ no: 'T100', role: 'owner', pin: '1234', username: 'owner.t' });
  await createEmployee({ no: 'T200', role: 'service_advisor', pin: '5678', username: 'aviseur.t' });
  await createEmployee({ no: 'T300', role: 'technician', pin: '9999', username: 'tech.t' });
  await createEmployee({ no: 'T400', role: 'owner', pin: '4321', username: 'lock.t' });
});

test('connexion : bon NIP ouvre une session et ne renvoie jamais le NIP', async () => {
  const res = await login('T100', '1234');
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.ok(body.token.length > 20);
  assert.equal(body.user.employee_no, 'T100');
  assert.ok(body.user.permissions.includes('settings.manage'));
  assert.ok(!JSON.stringify(body).includes('scrypt'), 'le hachage du NIP ne doit pas sortir');
  assert.ok(!JSON.stringify(body).includes('1234'), 'le NIP ne doit pas sortir');
});

test('connexion : mauvais NIP refusé, numéro inconnu refusé avec le même message', async () => {
  const wrongPin = await login('T100', '0000');
  const unknown = await login('ZZZZ', '1234');
  assert.equal(wrongPin.statusCode, 401);
  assert.equal(unknown.statusCode, 401);
  assert.equal(wrongPin.json().error, unknown.json().error);
});

test('connexion : compte verrouillé après 5 échecs', async () => {
  for (let i = 0; i < 5; i++) {
    const res = await login('T400', '0000');
    assert.equal(res.statusCode, 401);
  }
  const locked = await login('T400', '4321');
  assert.equal(locked.statusCode, 423, 'même le bon NIP est refusé pendant le verrouillage');
});

test('routes protégées : sans jeton, 401', async () => {
  const res = await app.inject({ method: 'GET', url: '/api/customers' });
  assert.equal(res.statusCode, 401);
});

test('permissions : un technicien ne peut pas créer de client', async () => {
  const token = await tokenFor('T300', '9999');
  const res = await app.inject({
    method: 'POST', url: '/api/customers', headers: auth(token),
    payload: { kind: 'person', first_name: 'Ana', last_name: 'Roy', phones: [{ number: '514-555-0100' }] },
  });
  assert.equal(res.statusCode, 403);
});

test('clients : création avec code généré, téléphone normalisé, validation des champs', async () => {
  const token = await tokenFor('T200', '5678');

  const bad = await app.inject({
    method: 'POST', url: '/api/customers', headers: auth(token),
    payload: { kind: 'person', first_name: 'Ana', phones: [{ number: '514-555-0100' }] },
  });
  assert.equal(bad.statusCode, 400);
  assert.match(bad.json().error, /nom/i);

  const badPhone = await app.inject({
    method: 'POST', url: '/api/customers', headers: auth(token),
    payload: { kind: 'person', first_name: 'Ana', last_name: 'Gagnon', phones: [{ number: '123' }] },
  });
  assert.equal(badPhone.statusCode, 400);
  assert.ok(badPhone.json().fields.phones !== undefined || badPhone.json().fields['phones.0.number'] !== undefined);

  const created = await app.inject({
    method: 'POST', url: '/api/customers', headers: auth(token),
    payload: { kind: 'person', first_name: 'Julie', last_name: 'Gagnon', phones: [{ number: '(514) 555-0142' }], email: 'julie@example.ca' },
  });
  assert.equal(created.statusCode, 201);
  const c = created.json().customer;
  assert.equal(c.customer_code, 'GAGN00');
  assert.equal(c.phones[0].number, '+15145550142');

  const second = await app.inject({
    method: 'POST', url: '/api/customers', headers: auth(token),
    payload: { kind: 'person', first_name: 'Marc', last_name: 'Gagnon', phones: [{ number: '514-555-0200' }] },
  });
  assert.equal(second.json().customer.customer_code, 'GAGN01', 'deux Gagnon ne partagent pas le même code');
});

test('véhicules : VIN valide, VIN invalide refusé, VIN en double refusé', async () => {
  const token = await tokenFor('T200', '5678');
  const created = await app.inject({
    method: 'POST', url: '/api/customers', headers: auth(token),
    payload: { kind: 'person', first_name: 'Luc', last_name: 'Tremblay', phones: [{ number: '514-555-0300' }] },
  });
  const customerId = created.json().customer.id;

  const invalid = await app.inject({
    method: 'POST', url: `/api/customers/${customerId}/vehicles`, headers: auth(token),
    payload: { make: 'Ford', model: 'F-150', vin: 'IIIIIIIIIIIIIIIII' },
  });
  assert.equal(invalid.statusCode, 400);
  assert.match(invalid.json().error, /VIN/);

  const vin = 'KM8J3CA46NU123456';
  const ok = await app.inject({
    method: 'POST', url: `/api/customers/${customerId}/vehicles`, headers: auth(token),
    payload: { make: 'Hyundai', model: 'Tucson', model_year: 2022, vin, plate: 'abc 123', mileage: 50000 },
  });
  assert.equal(ok.statusCode, 201);
  assert.equal(ok.json().vehicle.plate, 'ABC 123', 'la plaque est mise en majuscules');

  const dup = await app.inject({
    method: 'POST', url: `/api/customers/${customerId}/vehicles`, headers: auth(token),
    payload: { make: 'Kia', model: 'Sportage', vin },
  });
  assert.equal(dup.statusCode, 409);
  assert.match(dup.json().error, /VIN/);
});

test('recherche : par nom, code client, téléphone (4 derniers chiffres), plaque', async () => {
  const token = await tokenFor('T200', '5678');
  await app.inject({
    method: 'POST', url: '/api/customers', headers: auth(token),
    payload: { kind: 'person', first_name: 'Sophie', last_name: 'Lavoie', phones: [{ number: '438-555-7788' }] },
  });
  const created = await app.inject({
    method: 'POST', url: '/api/customers', headers: auth(token),
    payload: { kind: 'person', first_name: 'Daniel', last_name: 'Bouchard', phones: [{ number: '450-555-1234' }] },
  });
  const danielId = created.json().customer.id;
  await app.inject({
    method: 'POST', url: `/api/customers/${danielId}/vehicles`, headers: auth(token),
    payload: { make: 'BMW', model: 'X2', plate: 'DEF456' },
  });

  const search = async (q) => (await app.inject({ method: 'GET', url: `/api/customers?q=${encodeURIComponent(q)}`, headers: auth(token) })).json().customers.map((c) => c.last_name);
  assert.deepEqual(await search('lavoie'), ['Lavoie']);
  assert.deepEqual(await search('BOUC'), ['Bouchard']);
  assert.deepEqual(await search('SOPH'), ['Lavoie']);
  assert.deepEqual(await search('7788'), ['Lavoie']);
  assert.deepEqual(await search('def 456'), []);
  assert.deepEqual(await search('DEF456'), ['Bouchard']);
  assert.deepEqual(await search('zzz-inconnu'), []);
});

test('archivage : un client archivé disparaît de la liste active et reste accessible', async () => {
  const token = await tokenFor('T100', '1234');
  const created = await app.inject({
    method: 'POST', url: '/api/customers', headers: auth(token),
    payload: { kind: 'company', company_name: 'Transport Lefebvre inc.', phones: [{ number: '514-555-0400' }] },
  });
  const id = created.json().customer.id;
  assert.equal(created.json().customer.customer_code, 'TRAN00');

  await app.inject({ method: 'POST', url: `/api/customers/${id}/archive`, headers: auth(token), payload: {} });
  const active = (await app.inject({ method: 'GET', url: '/api/customers', headers: auth(token) })).json().customers;
  const archived = (await app.inject({ method: 'GET', url: '/api/customers?archived=true', headers: auth(token) })).json().customers;
  assert.equal(active.length, 0);
  assert.equal(archived.length, 1);

  const detail = await app.inject({ method: 'GET', url: `/api/customers/${id}`, headers: auth(token) });
  assert.equal(detail.json().customer.is_archived, true);
});

test('modification de client : anciens et nouveaux champs, journal d\'audit écrit', async () => {
  const token = await tokenFor('T100', '1234');
  const created = await app.inject({
    method: 'POST', url: '/api/customers', headers: auth(token),
    payload: { kind: 'person', first_name: 'Ana', last_name: 'Roy', phones: [{ number: '514-555-0500' }] },
  });
  const id = created.json().customer.id;
  const updated = await app.inject({
    method: 'PUT', url: `/api/customers/${id}`, headers: auth(token),
    payload: { kind: 'person', first_name: 'Ana', last_name: 'Roy-Martin', phones: [{ number: '514-555-0501' }, { number: '514-555-0502', label: 'bureau' }] },
  });
  assert.equal(updated.statusCode, 200);
  assert.equal(updated.json().customer.last_name, 'Roy-Martin');
  assert.equal(updated.json().customer.phones.length, 2);

  const { rows } = await pool.query("SELECT action FROM audit_logs WHERE entity_id = $1 ORDER BY id", [id]);
  assert.deepEqual(rows.map((r) => r.action), ['customer.create', 'customer.update']);
});

test('réglages : seul un propriétaire ou chef peut les modifier ; changement audité', async () => {
  const advisor = await tokenFor('T200', '5678');
  const denied = await app.inject({
    method: 'PUT', url: '/api/settings', headers: auth(advisor),
    payload: { name: 'Hack', tps_rate: 0.05, tvq_rate: 0.09975, slot_minutes: 30, vehicles_per_slot: 2, loyalty_enabled: true, loyalty_rate_pct: 2 },
  });
  assert.equal(denied.statusCode, 403);

  const owner = await tokenFor('T100', '1234');
  const ok = await app.inject({
    method: 'PUT', url: '/api/settings', headers: auth(owner),
    payload: { name: 'BIT\'mec Démo Auto', tps_rate: 0.05, tvq_rate: 0.09975, slot_minutes: 30, vehicles_per_slot: 2, loyalty_enabled: true, loyalty_rate_pct: 2, city: 'Montréal' },
  });
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.json().settings.name, 'BIT\'mec Démo Auto');

  const read = await app.inject({ method: 'GET', url: '/api/settings', headers: auth(advisor) });
  assert.equal(read.json().settings.name, 'BIT\'mec Démo Auto');
  assert.equal(read.json().settings.tvq_rate, '0.09975');

  const { rows } = await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE action = 'settings.update'");
  assert.equal(rows[0].n, 1);
});

test('employés : création, NIP jamais exposé, réinitialisation du NIP, aucune auto-désactivation', async () => {
  const owner = await tokenFor('T100', '1234');
  const created = await app.inject({
    method: 'POST', url: '/api/employees', headers: auth(owner),
    payload: { employee_no: 'e050', full_name: 'Nouveau Comptoir', username: 'comptoir.050', role_code: 'front_desk', pin: '7351' },
  });
  assert.equal(created.statusCode, 201);
  assert.equal(created.json().employee.employee_no, 'E050');
  const createdText = JSON.stringify(created.json());
  assert.ok(!createdText.includes('scrypt'), 'aucun hachage de NIP dans la réponse');
  assert.ok(!createdText.includes('7351'), 'le NIP en clair n\'apparaît pas dans la réponse');
  assert.ok(!('pin_hash' in created.json().employee));

  const newToken = await tokenFor('E050', '7351');
  assert.ok(newToken);

  const id = created.json().employee.id;
  const reset = await app.inject({ method: 'POST', url: `/api/employees/${id}/pin`, headers: auth(owner), payload: { pin: '0007' } });
  assert.equal(reset.statusCode, 200);
  assert.equal((await login('E050', '7351')).statusCode, 401);
  assert.equal((await login('E050', '0007')).statusCode, 200);

  const selfDisable = await app.inject({
    method: 'PATCH', url: `/api/employees/${(await pool.query("SELECT id FROM employees WHERE employee_no = 'T100'")).rows[0].id}`,
    headers: auth(owner), payload: { is_active: false },
  });
  assert.equal(selfDisable.statusCode, 400);

  const list = await app.inject({ method: 'GET', url: '/api/employees', headers: auth(owner) });
  assert.ok(!list.body.includes('pin_hash'));
});

test('numérotation : BT, FA et ES s\'incrémentent séparément, format à 4 chiffres', async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    assert.equal(await nextDocumentNumber(client, 'BT'), 'BT0001');
    assert.equal(await nextDocumentNumber(client, 'BT'), 'BT0002');
    assert.equal(await nextDocumentNumber(client, 'FA'), 'FA0001');
    assert.equal(await nextDocumentNumber(client, 'ES'), 'ES0001');
    await client.query('ROLLBACK');
  } finally {
    client.release();
  }
});

test('tableau de bord : compteurs réels depuis la base', async () => {
  const token = await tokenFor('T200', '5678');
  await app.inject({
    method: 'POST', url: '/api/customers', headers: auth(token),
    payload: { kind: 'person', first_name: 'Test', last_name: 'Compteur', phones: [{ number: '514-555-0600' }] },
  });
  const res = await app.inject({ method: 'GET', url: '/api/dashboard', headers: auth(token) });
  assert.equal(res.statusCode, 200);
  const { counts } = res.json();
  assert.equal(counts.customers, 1);
  assert.equal(counts.vehicles, 0);
  assert.equal(counts.open_work_orders, 0);
  assert.equal(counts.outstanding_balance, 0);
});

test('déconnexion : le jeton n\'est plus valide', async () => {
  const token = await tokenFor('T200', '5678');
  assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: auth(token) })).statusCode, 200);
  await app.inject({ method: 'POST', url: '/api/auth/logout', headers: auth(token) });
  assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: auth(token) })).statusCode, 401);
});

test('véhicules : les champs laissés vides (formulaire) sont acceptés comme absents', async () => {
  const token = await tokenFor('T200', '5678');
  const created = await app.inject({
    method: 'POST', url: '/api/customers', headers: auth(token),
    payload: { kind: 'person', first_name: 'Vide', last_name: 'Champs', phones: [{ number: '514-555-0700' }] },
  });
  const id = created.json().customer.id;
  const res = await app.inject({
    method: 'POST', url: `/api/customers/${id}/vehicles`, headers: auth(token),
    payload: { make: 'Honda', model: 'Civic', model_year: '', color: '', vin: '', plate: '', mileage: '', engine: '', fuel_type: '' },
  });
  assert.equal(res.statusCode, 201, res.body);
  assert.equal(res.json().vehicle.model_year, null);
  assert.equal(res.json().vehicle.vin, null);
});
