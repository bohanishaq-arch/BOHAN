import { useEffect, useState, useCallback } from 'react';
import { Plus, Loader2, KeyRound, UserX, UserCheck } from 'lucide-react';
import { api } from '../lib/api.js';
import { PageHeader, Loading, Modal, Field, Badge, ConfirmDialog, useToast } from '../components/ui.jsx';
import { mapFieldErrors } from '../components/CustomerForm.jsx';

const EMPTY_NEW = { employee_no: '', full_name: '', username: '', position: '', role_code: 'front_desk', pin: '' };

export default function Employees() {
  const toast = useToast();
  const [employees, setEmployees] = useState(null);
  const [roles, setRoles] = useState([]);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(EMPTY_NEW);
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState('');
  const [saving, setSaving] = useState(false);
  const [pinTarget, setPinTarget] = useState(null);
  const [pinValue, setPinValue] = useState('');
  const [toggleTarget, setToggleTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [{ employees: list }, { roles: r }] = await Promise.all([api('/api/employees'), api('/api/roles')]);
      setEmployees(list);
      setRoles(r);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const submitNew = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    setGeneral('');
    try {
      await api('/api/employees', { method: 'POST', body: form });
      toast('Employé créé.');
      setCreating(false);
      setForm(EMPTY_NEW);
      await load();
    } catch (err) {
      setGeneral(err.message);
      setErrors(mapFieldErrors(err.fields));
    } finally {
      setSaving(false);
    }
  };

  const savePin = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api(`/api/employees/${pinTarget.id}/pin`, { method: 'POST', body: { pin: pinValue } });
      toast(`NIP réinitialisé pour ${pinTarget.full_name}.`);
      setPinTarget(null);
      setPinValue('');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async () => {
    setBusy(true);
    try {
      await api(`/api/employees/${toggleTarget.id}`, { method: 'PATCH', body: { is_active: !toggleTarget.is_active } });
      toast(toggleTarget.is_active ? 'Compte désactivé.' : 'Compte réactivé.');
      setToggleTarget(null);
      await load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Employés et NIP"
        subtitle="Chaque employé se connecte avec son numéro d'employé et son NIP. Les NIP ne sont jamais affichés."
        actions={<button type="button" className="btn-accent" onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> Nouvel employé</button>}
      />
      {error && <div role="alert" className="mb-4 rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {!employees && !error && <Loading />}

      {employees && (
        <div className="card overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="th">N° employé</th>
                <th className="th">Nom</th>
                <th className="th">Rôle</th>
                <th className="th">Utilisateur</th>
                <th className="th">Statut</th>
                <th className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {employees.map((emp) => (
                <tr key={emp.id}>
                  <td className="td font-mono">{emp.employee_no}</td>
                  <td className="td font-medium text-navy">{emp.full_name}{emp.position ? <span className="block text-xs text-slate-400">{emp.position}</span> : null}</td>
                  <td className="td">{emp.role_label}</td>
                  <td className="td font-mono text-xs">{emp.username}</td>
                  <td className="td">{emp.is_active ? <Badge tone="green">Actif</Badge> : <Badge>Désactivé</Badge>}</td>
                  <td className="td">
                    <div className="flex justify-end gap-2">
                      <button type="button" className="btn-ghost !px-2 !py-1 text-xs" onClick={() => { setPinTarget(emp); setPinValue(''); }}>
                        <KeyRound className="h-3.5 w-3.5" /> Changer le NIP
                      </button>
                      <button type="button" className="btn-ghost !px-2 !py-1 text-xs" onClick={() => setToggleTarget(emp)}>
                        {emp.is_active ? <><UserX className="h-3.5 w-3.5" /> Désactiver</> : <><UserCheck className="h-3.5 w-3.5" /> Réactiver</>}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={creating}
        title="Nouvel employé"
        onClose={saving ? undefined : () => setCreating(false)}
        footer={(
          <>
            <button type="button" className="btn-ghost" onClick={() => setCreating(false)} disabled={saving}>Annuler</button>
            <button type="submit" form="employee-form" className="btn-accent" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Créer l'employé
            </button>
          </>
        )}
      >
        <form id="employee-form" onSubmit={submitNew} noValidate className="space-y-4">
          {general && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{general}</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="N° employé *" htmlFor="emp-no" error={errors.employee_no}>
              <input id="emp-no" value={form.employee_no} onChange={(e) => setForm({ ...form, employee_no: e.target.value })} placeholder="ex. E004" className="w-full uppercase" />
            </Field>
            <Field label="Nom complet *" htmlFor="emp-name" error={errors.full_name}>
              <input id="emp-name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="w-full" />
            </Field>
            <Field label="Nom d'utilisateur *" htmlFor="emp-user" error={errors.username}>
              <input id="emp-user" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className="w-full" />
            </Field>
            <Field label="Fonction" htmlFor="emp-pos" error={errors.position}>
              <input id="emp-pos" value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} className="w-full" />
            </Field>
            <Field label="Rôle *" htmlFor="emp-role" error={errors.role_code}>
              <select id="emp-role" value={form.role_code} onChange={(e) => setForm({ ...form, role_code: e.target.value })} className="w-full">
                {roles.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
              </select>
            </Field>
            <Field label="NIP (4 à 6 chiffres) *" htmlFor="emp-pin" error={errors.pin}>
              <input id="emp-pin" type="password" inputMode="numeric" value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, '').slice(0, 6) })} className="w-full tracking-widest" />
            </Field>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(pinTarget)}
        title={pinTarget ? `Nouveau NIP pour ${pinTarget.full_name}` : ''}
        onClose={busy ? undefined : () => setPinTarget(null)}
        footer={(
          <>
            <button type="button" className="btn-ghost" onClick={() => setPinTarget(null)} disabled={busy}>Annuler</button>
            <button type="submit" form="pin-form" className="btn-primary" disabled={busy || pinValue.length < 4}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Enregistrer le NIP
            </button>
          </>
        )}
      >
        <form id="pin-form" onSubmit={savePin} className="space-y-3">
          <Field label="Nouveau NIP (4 à 6 chiffres)" htmlFor="pin-new" hint="L'ancien NIP cesse de fonctionner immédiatement.">
            <input id="pin-new" type="password" inputMode="numeric" value={pinValue} onChange={(e) => setPinValue(e.target.value.replace(/\D/g, '').slice(0, 6))} className="w-full tracking-widest" autoFocus />
          </Field>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        busy={busy}
        danger={Boolean(toggleTarget?.is_active)}
        title={toggleTarget?.is_active ? 'Désactiver ce compte ?' : 'Réactiver ce compte ?'}
        message={toggleTarget?.is_active
          ? `${toggleTarget?.full_name} ne pourra plus se connecter. Les données qu'il a créées sont conservées.`
          : `${toggleTarget?.full_name} pourra de nouveau se connecter avec son NIP.`}
        confirmLabel={toggleTarget?.is_active ? 'Désactiver' : 'Réactiver'}
        onConfirm={toggleActive}
        onCancel={() => setToggleTarget(null)}
      />
    </>
  );
}
