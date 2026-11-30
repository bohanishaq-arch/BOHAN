import { z } from 'zod';

/** Normalise un numéro nord-américain en E.164 (+1XXXXXXXXXX). Retourne null si invalide. */
export function normalizePhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return null;
}

/** Un champ laissé vide dans un formulaire arrive comme '' : on le traite comme absent. */
const blankToNull = (v) => (typeof v === 'string' && v.trim() === '' ? null : v);

const phoneField = z.string().min(1, 'Téléphone requis.').refine((v) => normalizePhone(v) !== null, 'Numéro de téléphone invalide.');
const optionalText = (max) => z.string().trim().max(max).nullish().transform((v) => v || null);

export const customerInput = z.object({
  kind: z.enum(['person', 'company']).default('person'),
  gender: z.preprocess(blankToNull, z.enum(['masculin', 'feminin', 'compagnie']).nullish()).transform((v) => v || null),
  first_name: optionalText(80),
  last_name: optionalText(80),
  company_name: optionalText(120),
  email: z.string().trim().email('Courriel invalide.').max(200).or(z.literal('')).nullish().transform((v) => v || null),
  phones: z.array(z.object({
    label: z.string().max(30).default('mobile'),
    number: phoneField,
    is_primary: z.boolean().optional(),
  })).min(1, 'Au moins un téléphone est requis.'),
  address_line: optionalText(200),
  city: optionalText(100),
  province: optionalText(60),
  postal_code: optionalText(10),
  language: z.enum(['fr', 'en']).default('fr'),
  notes: optionalText(2000),
}).superRefine((c, ctx) => {
  if (c.kind === 'person' && (!c.first_name || !c.last_name)) {
    ctx.addIssue({ code: 'custom', message: 'Prénom et nom sont requis.', path: ['last_name'] });
  }
  if (c.kind === 'company' && !c.company_name) {
    ctx.addIssue({ code: 'custom', message: 'Le nom de la compagnie est requis.', path: ['company_name'] });
  }
});

// VIN : 17 caractères, sans I, O ni Q
const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;

export const vehicleInput = z.object({
  make: z.string().trim().min(1, 'Marque requise.').max(60),
  model: z.string().trim().min(1, 'Modèle requis.').max(60),
  model_year: z.preprocess(blankToNull, z.coerce.number().int().min(1900, 'Année invalide.').max(2100, 'Année invalide.').nullish()).transform((v) => v ?? null),
  color: optionalText(40),
  vin: z.preprocess(blankToNull, z.string().trim().toUpperCase()
    .refine((v) => VIN_RE.test(v), 'Le VIN doit contenir 17 caractères valides (sans I, O, Q).').nullish())
    .transform((v) => v || null),
  plate: z.preprocess(blankToNull, z.string().trim().toUpperCase().max(15).nullish()).transform((v) => v || null),
  mileage: z.preprocess(blankToNull, z.coerce.number().int('Kilométrage invalide.').min(0, 'Kilométrage invalide.').max(9999999, 'Kilométrage invalide.').nullish()).transform((v) => v ?? null),
  engine: optionalText(60),
  fuel_type: z.preprocess(blankToNull, z.enum(['essence', 'diesel', 'hybride', 'electrique', 'autre']).nullish()).transform((v) => v || null),
});

export const garageSettingsInput = z.object({
  name: z.string().trim().min(1, 'Nom du garage requis.').max(120),
  address_line: optionalText(200),
  city: optionalText(100),
  province: optionalText(60),
  postal_code: optionalText(10),
  phone: optionalText(30),
  email: z.string().trim().email('Courriel invalide.').or(z.literal('')).nullish().transform((v) => v || null),
  tps_number: optionalText(30),
  tvq_number: optionalText(30),
  tps_rate: z.coerce.number().min(0).max(1),
  tvq_rate: z.coerce.number().min(0).max(1),
  slot_minutes: z.coerce.number().int().min(5).max(240),
  vehicles_per_slot: z.coerce.number().int().min(1).max(50),
  loyalty_enabled: z.boolean(),
  loyalty_rate_pct: z.coerce.number().min(0).max(100),
});

export const employeeInput = z.object({
  employee_no: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,10}$/, 'Numéro d\'employé invalide (lettres et chiffres).'),
  full_name: z.string().trim().min(1, 'Nom requis.').max(120),
  position: optionalText(80),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,40}$/, 'Nom d\'utilisateur invalide (3 à 40 caractères).'),
  role_code: z.string().min(1, 'Rôle requis.'),
  pin: z.string().regex(/^\d{4,6}$/, 'Le NIP doit contenir de 4 à 6 chiffres.'),
});

export const employeeUpdate = z.object({
  full_name: z.string().trim().min(1).max(120).optional(),
  position: optionalText(80),
  role_code: z.string().min(1).optional(),
  is_active: z.boolean().optional(),
});

export const pinInput = z.object({
  pin: z.string().regex(/^\d{4,6}$/, 'Le NIP doit contenir de 4 à 6 chiffres.'),
});
