import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb);
const SESSION_HOURS = 12;
export const LOCK_AFTER_FAILURES = 5;
export const LOCK_MINUTES = 15;

/** Hache un NIP (scrypt + sel aléatoire). Le NIP n'est jamais stocké en clair. */
export async function hashPin(pin) {
  const salt = randomBytes(16);
  const key = await scrypt(String(pin), salt, 64);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPin(pin, stored) {
  const [scheme, saltB64, keyB64] = String(stored).split('$');
  if (scheme !== 'scrypt' || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, 'base64');
  const actual = await scrypt(String(pin), Buffer.from(saltB64, 'base64'), expected.length);
  return timingSafeEqual(expected, actual);
}

export const sha256 = (value) => createHash('sha256').update(value).digest('hex');

export async function createSession(client, employeeId) {
  const token = randomBytes(32).toString('base64url');
  await client.query(
    `INSERT INTO employee_sessions (employee_id, token_hash, expires_at)
     VALUES ($1, $2, now() + make_interval(hours => $3))`,
    [employeeId, sha256(token), SESSION_HOURS],
  );
  return token;
}

/** preHandler : exige un jeton valide et place l'employé dans request.user. */
export function authenticate(pool) {
  return async function authenticateHook(request, reply) {
    const header = request.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) return reply.code(401).send({ error: 'Connexion requise.' });

    const { rows } = await pool.query(
      `SELECT e.id, e.employee_no, e.full_name, e.position, r.code AS role_code,
              COALESCE(array_agg(rp.permission_code) FILTER (WHERE rp.permission_code IS NOT NULL), '{}') AS permissions
       FROM employee_sessions s
       JOIN employees e ON e.id = s.employee_id AND e.is_active
       JOIN roles r ON r.id = e.role_id
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       WHERE s.token_hash = $1 AND s.expires_at > now()
       GROUP BY e.id, r.code`,
      [sha256(token)],
    );
    if (rows.length === 0) return reply.code(401).send({ error: 'Session expirée ou invalide.' });

    const user = rows[0];
    user.permissions = new Set(user.permissions);
    request.user = user;
    request.token = token;
    await pool.query('UPDATE employee_sessions SET last_seen_at = now() WHERE token_hash = $1', [sha256(token)]);
    return undefined;
  };
}

/** preHandler : exige une permission (à utiliser après authenticate). */
export function requirePermission(code) {
  return async function permissionHook(request, reply) {
    if (!request.user?.permissions.has(code)) {
      return reply.code(403).send({ error: 'Accès refusé pour votre rôle.' });
    }
    return undefined;
  };
}

/** Réponse publique d'un employé : jamais de NIP, jamais de hachage. */
export function publicUser(user) {
  return {
    id: user.id,
    employee_no: user.employee_no,
    full_name: user.full_name,
    position: user.position,
    role_code: user.role_code,
    permissions: [...user.permissions],
  };
}
