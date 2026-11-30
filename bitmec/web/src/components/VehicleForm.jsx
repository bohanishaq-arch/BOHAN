import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { Modal, Field, useToast } from './ui.jsx';
import { mapFieldErrors } from './CustomerForm.jsx';

const EMPTY = { make: '', model: '', model_year: '', color: '', vin: '', plate: '', mileage: '', engine: '', fuel_type: '' };

/** Ajout ou modification d'un véhicule rattaché à un client. */
export default function VehicleForm({ open, onClose, customerId, vehicle, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(vehicle ? { ...EMPTY, ...Object.fromEntries(Object.entries(vehicle).map(([k, v]) => [k, v ?? ''])) } : EMPTY);
      setErrors({});
      setGeneral('');
    }
  }, [open, vehicle]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    setGeneral('');
    try {
      const path = vehicle ? `/api/vehicles/${vehicle.id}` : `/api/customers/${customerId}/vehicles`;
      const { vehicle: saved } = await api(path, { method: vehicle ? 'PUT' : 'POST', body: form });
      toast(vehicle ? 'Véhicule mis à jour.' : 'Véhicule ajouté.');
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setGeneral(err.message);
      setErrors(mapFieldErrors(err.fields));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={vehicle ? 'Modifier le véhicule' : 'Ajouter un véhicule'}
      onClose={saving ? undefined : onClose}
      size="lg"
      footer={(
        <>
          <button type="button" className="btn-ghost" onClick={onClose} disabled={saving}>Annuler</button>
          <button type="submit" form="vehicle-form" className="btn-accent" disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Enregistrer
          </button>
        </>
      )}
    >
      <form id="vehicle-form" onSubmit={submit} noValidate className="space-y-4">
        {general && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{general}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Marque *" htmlFor="make" error={errors.make}><input id="make" value={form.make} onChange={set('make')} className="w-full" /></Field>
          <Field label="Modèle *" htmlFor="model" error={errors.model}><input id="model" value={form.model} onChange={set('model')} className="w-full" /></Field>
          <Field label="Année" htmlFor="model_year" error={errors.model_year}><input id="model_year" inputMode="numeric" value={form.model_year} onChange={set('model_year')} className="w-full" /></Field>
          <Field label="Couleur" htmlFor="color" error={errors.color}><input id="color" value={form.color} onChange={set('color')} className="w-full" /></Field>
          <Field label="VIN (17 caractères)" htmlFor="vin" error={errors.vin} className="sm:col-span-2">
            <input id="vin" value={form.vin} onChange={set('vin')} maxLength={17} className="w-full font-mono uppercase" />
          </Field>
          <Field label="Plaque" htmlFor="plate" error={errors.plate}><input id="plate" value={form.plate} onChange={set('plate')} className="w-full uppercase" /></Field>
          <Field label="Kilométrage" htmlFor="mileage" error={errors.mileage}><input id="mileage" inputMode="numeric" value={form.mileage} onChange={set('mileage')} className="w-full" /></Field>
          <Field label="Moteur" htmlFor="engine" error={errors.engine}><input id="engine" value={form.engine} onChange={set('engine')} placeholder="ex. 2.0 L" className="w-full" /></Field>
          <Field label="Carburant" htmlFor="fuel_type" error={errors.fuel_type}>
            <select id="fuel_type" value={form.fuel_type} onChange={set('fuel_type')} className="w-full">
              <option value="">—</option>
              <option value="essence">Essence</option>
              <option value="diesel">Diesel</option>
              <option value="hybride">Hybride</option>
              <option value="electrique">Électrique</option>
              <option value="autre">Autre</option>
            </select>
          </Field>
        </div>
      </form>
    </Modal>
  );
}
