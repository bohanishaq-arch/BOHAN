import { useEffect, useState } from 'react';
import { Trash2, Loader2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { Modal, Field, useToast } from './ui.jsx';

const EMPTY = {
  kind: 'person',
  gender: '',
  first_name: '',
  last_name: '',
  company_name: '',
  email: '',
  phones: [{ label: 'mobile', number: '', is_primary: true }],
  address_line: '',
  city: '',
  province: 'QC',
  postal_code: '',
  language: 'fr',
  notes: '',
};

function fromCustomer(c) {
  return {
    ...EMPTY,
    kind: c.kind,
    gender: c.gender || '',
    first_name: c.first_name || '',
    last_name: c.last_name || '',
    company_name: c.company_name || '',
    email: c.email || '',
    phones: c.phones?.length ? c.phones.map((p) => ({ label: p.label, number: p.number, is_primary: p.is_primary })) : EMPTY.phones,
    address_line: c.address_line || '',
    city: c.city || '',
    province: c.province || '',
    postal_code: c.postal_code || '',
    language: c.language || 'fr',
    notes: c.notes || '',
  };
}

/** Formulaire client (création et modification). Les erreurs du serveur sont affichées par champ. */
export default function CustomerForm({ open, onClose, customer, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [general, setGeneral] = useState('');

  useEffect(() => {
    if (open) {
      setForm(customer ? fromCustomer(customer) : EMPTY);
      setErrors({});
      setGeneral('');
    }
  }, [open, customer]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const setPhone = (i, key, value) => setForm((f) => ({
    ...f,
    phones: f.phones.map((p, idx) => (idx === i ? { ...p, [key]: value } : p)),
  }));
  const addPhone = () => setForm((f) => ({ ...f, phones: [...f.phones, { label: 'autre', number: '', is_primary: false }] }));
  const removePhone = (i) => setForm((f) => ({ ...f, phones: f.phones.filter((_, idx) => idx !== i) }));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    setGeneral('');
    const payload = {
      ...form,
      gender: form.kind === 'company' ? 'compagnie' : (form.gender || null),
      first_name: form.kind === 'person' ? form.first_name : null,
      last_name: form.kind === 'person' ? form.last_name : null,
      company_name: form.kind === 'company' ? form.company_name : null,
      phones: form.phones.filter((p) => p.number.trim()),
    };
    try {
      const path = customer ? `/api/customers/${customer.id}` : '/api/customers';
      const { customer: saved } = await api(path, { method: customer ? 'PUT' : 'POST', body: payload });
      toast(customer ? 'Fiche client mise à jour.' : `Client créé : ${saved.customer_code}`);
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setGeneral(err.message);
      setErrors(mapFieldErrors(err.fields));
    } finally {
      setSaving(false);
    }
  };

  const isCompany = form.kind === 'company';

  return (
    <Modal
      open={open}
      size="lg"
      title={customer ? 'Modifier le client' : 'Nouveau client'}
      onClose={saving ? undefined : onClose}
      footer={(
        <>
          <button type="button" className="btn-ghost" onClick={onClose} disabled={saving}>Annuler</button>
          <button type="submit" form="customer-form" className="btn-accent" disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Enregistrer
          </button>
        </>
      )}
    >
      <form id="customer-form" onSubmit={submit} noValidate className="space-y-5">
        {general && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{general}</p>}

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Type de client" htmlFor="kind" className="sm:col-span-1">
            <select id="kind" value={form.kind} onChange={set('kind')} className="w-full">
              <option value="person">Particulier</option>
              <option value="company">Compagnie</option>
            </select>
          </Field>
          {!isCompany && (
            <Field label="Sexe" htmlFor="gender" className="sm:col-span-2" error={errors.gender}>
              <select id="gender" value={form.gender} onChange={set('gender')} className="w-full">
                <option value="">—</option>
                <option value="masculin">Masculin</option>
                <option value="feminin">Féminin</option>
              </select>
            </Field>
          )}
        </div>

        {isCompany ? (
          <Field label="Nom de la compagnie *" htmlFor="company_name" error={errors.company_name}>
            <input id="company_name" value={form.company_name} onChange={set('company_name')} className="w-full" />
          </Field>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Prénom *" htmlFor="first_name" error={errors.first_name}>
              <input id="first_name" value={form.first_name} onChange={set('first_name')} className="w-full" />
            </Field>
            <Field label="Nom *" htmlFor="last_name" error={errors.last_name}>
              <input id="last_name" value={form.last_name} onChange={set('last_name')} className="w-full" />
            </Field>
          </div>
        )}

        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className="label !mb-0">Téléphones *</span>
            <button type="button" onClick={addPhone} className="text-xs font-medium text-royal hover:underline">+ Ajouter un numéro</button>
          </div>
          <div className="space-y-2">
            {form.phones.map((p, i) => (
              <div key={i} className="flex items-start gap-2">
                <select aria-label={`Type du numéro ${i + 1}`} value={p.label} onChange={(e) => setPhone(i, 'label', e.target.value)} className="w-32">
                  <option value="mobile">Cellulaire</option>
                  <option value="maison">Maison</option>
                  <option value="bureau">Bureau</option>
                  <option value="autre">Autre</option>
                </select>
                <input
                  aria-label={`Numéro ${i + 1}`}
                  value={p.number}
                  onChange={(e) => setPhone(i, 'number', e.target.value)}
                  placeholder="514-555-0100"
                  className="flex-1"
                />
                {form.phones.length > 1 && (
                  <button type="button" onClick={() => removePhone(i)} aria-label={`Retirer le numéro ${i + 1}`} className="rounded p-2 text-slate-400 hover:bg-slate-100 hover:text-red-600">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
          {(errors.phones || errors['phones.0.number']) && (
            <p className="field-error" role="alert">{errors.phones || errors['phones.0.number']}</p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Courriel" htmlFor="email" error={errors.email}>
            <input id="email" type="email" value={form.email} onChange={set('email')} className="w-full" />
          </Field>
          <Field label="Langue" htmlFor="language">
            <select id="language" value={form.language} onChange={set('language')} className="w-full">
              <option value="fr">Français</option>
              <option value="en">English</option>
            </select>
          </Field>
        </div>

        <Field label="Adresse" htmlFor="address_line" error={errors.address_line}>
          <input id="address_line" value={form.address_line} onChange={set('address_line')} className="w-full" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Ville" htmlFor="city"><input id="city" value={form.city} onChange={set('city')} className="w-full" /></Field>
          <Field label="Province" htmlFor="province"><input id="province" value={form.province} onChange={set('province')} className="w-full" /></Field>
          <Field label="Code postal" htmlFor="postal_code"><input id="postal_code" value={form.postal_code} onChange={set('postal_code')} className="w-full" /></Field>
        </div>

        <Field label="Notes" htmlFor="notes" error={errors.notes}>
          <textarea id="notes" rows={3} value={form.notes} onChange={set('notes')} className="w-full" />
        </Field>
      </form>
    </Modal>
  );
}

/** Ramène les erreurs du serveur (clés pointées) à une carte simple champ → message. */
export function mapFieldErrors(fields) {
  if (!fields) return {};
  const out = {};
  for (const [k, v] of Object.entries(fields)) out[k] = v;
  return out;
}
