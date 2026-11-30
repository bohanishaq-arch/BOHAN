import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { PageHeader, Loading, Field, useToast } from '../components/ui.jsx';
import { mapFieldErrors } from '../components/CustomerForm.jsx';

/** Paramètres du garage : identité, taxes, rendez-vous, fidélité. Chaque valeur est enregistrée en base. */
export default function Settings() {
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    api('/api/settings')
      .then(({ settings }) => setForm({
        ...settings,
        tps_rate: Number(settings.tps_rate) * 100,
        tvq_rate: Number(settings.tvq_rate) * 100,
        loyalty_rate_pct: Number(settings.loyalty_rate_pct),
      }))
      .catch((err) => setLoadError(err.message));
  }, []);

  if (loadError) return <div role="alert" className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">{loadError}</div>;
  if (!form) return <Loading />;

  const set = (key) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    setGeneral('');
    try {
      const body = {
        ...form,
        // Les taux sont saisis en pourcentage (5 = 5 %) et stockés en fraction (0.05)
        tps_rate: Number(form.tps_rate) / 100,
        tvq_rate: Number(form.tvq_rate) / 100,
        slot_minutes: Number(form.slot_minutes),
        vehicles_per_slot: Number(form.vehicles_per_slot),
        loyalty_rate_pct: Number(form.loyalty_rate_pct),
      };
      const { settings } = await api('/api/settings', { method: 'PUT', body });
      setForm({
        ...settings,
        tps_rate: Number(settings.tps_rate) * 100,
        tvq_rate: Number(settings.tvq_rate) * 100,
        loyalty_rate_pct: Number(settings.loyalty_rate_pct),
      });
      toast('Paramètres enregistrés.');
    } catch (err) {
      setGeneral(err.message);
      setErrors(mapFieldErrors(err.fields));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Paramètres du garage"
        subtitle="Renseignez ces informations une seule fois. Elles apparaissent sur les estimations, bons de travail et factures."
        actions={(
          <button type="submit" form="settings-form" className="btn-accent" disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Enregistrer
          </button>
        )}
      />

      <form id="settings-form" onSubmit={submit} noValidate className="space-y-6">
        {general && <p role="alert" className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">{general}</p>}

        <section className="card p-5">
          <h2 className="mb-4 text-sm font-semibold text-navy">Identité du garage</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nom du garage *" htmlFor="name" error={errors.name} className="sm:col-span-2">
              <input id="name" value={form.name} onChange={set('name')} className="w-full" />
            </Field>
            <Field label="Adresse" htmlFor="address_line" error={errors.address_line}><input id="address_line" value={form.address_line || ''} onChange={set('address_line')} className="w-full" /></Field>
            <Field label="Ville" htmlFor="city"><input id="city" value={form.city || ''} onChange={set('city')} className="w-full" /></Field>
            <Field label="Province" htmlFor="province"><input id="province" value={form.province || ''} onChange={set('province')} className="w-full" /></Field>
            <Field label="Code postal" htmlFor="postal_code"><input id="postal_code" value={form.postal_code || ''} onChange={set('postal_code')} className="w-full" /></Field>
            <Field label="Téléphone" htmlFor="phone"><input id="phone" value={form.phone || ''} onChange={set('phone')} className="w-full" /></Field>
            <Field label="Courriel" htmlFor="email" error={errors.email}><input id="email" type="email" value={form.email || ''} onChange={set('email')} className="w-full" /></Field>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="mb-4 text-sm font-semibold text-navy">Taxes et devise</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="TPS (%)" htmlFor="tps_rate" error={errors.tps_rate}><input id="tps_rate" inputMode="decimal" value={form.tps_rate} onChange={set('tps_rate')} className="w-full" /></Field>
            <Field label="TVQ (%)" htmlFor="tvq_rate" error={errors.tvq_rate} hint="9,975 % au Québec"><input id="tvq_rate" inputMode="decimal" value={form.tvq_rate} onChange={set('tvq_rate')} className="w-full" /></Field>
            <Field label="No TPS" htmlFor="tps_number"><input id="tps_number" value={form.tps_number || ''} onChange={set('tps_number')} className="w-full" /></Field>
            <Field label="No TVQ" htmlFor="tvq_number"><input id="tvq_number" value={form.tvq_number || ''} onChange={set('tvq_number')} className="w-full" /></Field>
          </div>
          <p className="mt-3 text-xs text-slate-400">Devise : {form.currency}. Les taux en vigueur sont figés sur chaque document au moment de sa création.</p>
        </section>

        <section className="card p-5">
          <h2 className="mb-4 text-sm font-semibold text-navy">Rendez-vous</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Durée d'une plage (minutes)" htmlFor="slot_minutes" error={errors.slot_minutes}><input id="slot_minutes" inputMode="numeric" value={form.slot_minutes} onChange={set('slot_minutes')} className="w-full" /></Field>
            <Field label="Véhicules par plage" htmlFor="vehicles_per_slot" error={errors.vehicles_per_slot}><input id="vehicles_per_slot" inputMode="numeric" value={form.vehicles_per_slot} onChange={set('vehicles_per_slot')} className="w-full" /></Field>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="mb-4 text-sm font-semibold text-navy">Programme de fidélité</h2>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={form.loyalty_enabled} onChange={set('loyalty_enabled')} className="h-4 w-4" />
            Activer le programme de fidélité
          </label>
          <div className="mt-4 max-w-xs">
            <Field label="Taux de points (%)" htmlFor="loyalty_rate_pct" error={errors.loyalty_rate_pct} hint="Préréglages du guide : 1, 2 ou 5 %">
              <input id="loyalty_rate_pct" inputMode="decimal" value={form.loyalty_rate_pct} onChange={set('loyalty_rate_pct')} className="w-full" />
            </Field>
          </div>
        </section>

        <p className="text-xs text-slate-400">
          Modes de paiement, modèle de facture, écran clients, seuils d'anomalies et sauvegardes seront ajoutés avec leurs modules.
        </p>
      </form>
    </>
  );
}
