const TOKEN_KEY = 'bitmec.token';

export class ApiError extends Error {
  constructor(message, status, fields) {
    super(message);
    this.status = status;
    this.fields = fields || {};
  }
}

export const tokenStore = {
  get() {
    try { return window.localStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  set(token) {
    try { window.localStorage.setItem(TOKEN_KEY, token); } catch { /* stockage indisponible : session non mémorisée */ }
  },
  clear() {
    try { window.localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
  },
};

/** Appel API JSON. Lève ApiError avec le message du serveur (en français). */
export async function api(path, { method = 'GET', body, query } = {}) {
  const url = new URL(path, window.location.origin);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
    }
  }
  const headers = { Accept: 'application/json' };
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError('Impossible de joindre le serveur. Vérifiez la connexion.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/login')) {
      tokenStore.clear();
      window.dispatchEvent(new Event('bitmec:session-expired'));
    }
    throw new ApiError(data.error || `Erreur ${res.status}`, res.status, data.fields);
  }
  return data;
}

export const money = (value) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' }).format(Number(value || 0));

export const formatDate = (value) => (value ? new Intl.DateTimeFormat('fr-CA', { dateStyle: 'medium' }).format(new Date(value)) : '—');

export const formatDateTime = (value) => (value ? new Intl.DateTimeFormat('fr-CA', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—');

/** Affichage d'un numéro nord-américain : +14505557788 -> (450) 555-7788. Valeur inconnue laissée telle quelle. */
export const formatPhone = (value) => {
  const digits = String(value || '').replace(/\D/g, '');
  const local = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (local.length !== 10) return value || '—';
  return `(${local.slice(0, 3)}) ${local.slice(3, 6)}-${local.slice(6)}`;
};
