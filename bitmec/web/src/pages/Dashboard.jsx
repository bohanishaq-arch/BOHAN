import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { api, money } from '../lib/api.js';
import { PageHeader, Loading, Badge } from '../components/ui.jsx';
import { useAuth } from '../lib/auth.jsx';

function Card({ label, value, to, hint, tone = 'slate' }) {
  const accent = { slate: 'text-navy', orange: 'text-orange-600', green: 'text-emerald-700', blue: 'text-royal' }[tone];
  const body = (
    <div className="card h-full p-5">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-2 text-3xl font-semibold ${accent}`}>{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-400">{hint}</div>}
    </div>
  );
  if (!to) {
    return <div className="opacity-70" title="Module à venir">{body}</div>;
  }
  return <Link to={to} className="block transition hover:-translate-y-0.5 hover:shadow-md">{body}</Link>;
}

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData((await api('/api/dashboard')).counts);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <>
      <PageHeader
        title={`Bonjour, ${user?.full_name?.split(' ')[0] || ''}`}
        subtitle="Chiffres calculés directement à partir des données du garage."
        actions={<button type="button" className="btn-ghost" onClick={load} disabled={loading}>Actualiser</button>}
      />

      {loading && !data && <Loading />}
      {error && <div role="alert" className="mb-4 rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      {data && (
        <>
          <h2 className="mb-3 text-sm font-semibold text-navy">Clients et véhicules</h2>
          <div className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card label="Clients actifs" value={data.customers} to="/clients" hint="Ouvrir la liste des clients" tone="blue" />
            <Card label="Véhicules" value={data.vehicles} to="/clients" hint="Véhicules actifs" tone="blue" />
          </div>

          <h2 className="mb-3 text-sm font-semibold text-navy">Atelier et facturation</h2>
          <div className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card label="Bons de travail ouverts" value={data.open_work_orders} hint="Module à venir (phase 5)" />
            <Card label="En attente de pièces" value={data.waiting_parts} hint="Module à venir (phase 5)" tone="orange" />
            <Card label="En réparation" value={data.in_repair} hint="Module à venir (phase 5)" />
            <Card label="Prêts à livrer" value={data.ready_for_pickup} hint="Module à venir (phase 5)" tone="green" />
            <Card label="Techniciens au travail" value={data.active_punches} hint="Module à venir (phase 7)" />
            <Card label="Rendez-vous aujourd'hui" value={data.appointments_today} hint="Module à venir (phase 3)" />
            <Card label="Factures impayées" value={data.unpaid_invoices} hint={money(data.outstanding_balance) + ' à recevoir'} tone="orange" />
          </div>

          <h2 className="mb-3 text-sm font-semibold text-navy">Anomalies à régler</h2>
          <div className="card divide-y divide-slate-100">
            {[
              ['Bons de travail prêts non facturés', data.ready_not_invoiced],
              ['Factures impayées', data.unpaid_invoices],
            ].map(([label, n]) => (
              <div key={label} className="flex items-center justify-between px-5 py-3 text-sm">
                <span className="text-slate-700">{label}</span>
                {n > 0 ? <Badge tone="orange">{n}</Badge> : <Badge tone="green">Aucune</Badge>}
              </div>
            ))}
            <div className="px-5 py-3 text-xs text-slate-400">
              Les autres anomalies du guide (poinçons oubliés, estimations sans réponse, pièces manquantes, rendez-vous en retard)
              s'afficheront quand leurs modules seront construits.
            </div>
          </div>
        </>
      )}
    </>
  );
}
