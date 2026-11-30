import { useEffect, useState, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Plus, Archive, ArchiveRestore, Car, Phone, Mail, MapPin } from 'lucide-react';
import { api, money, formatDate, formatPhone } from '../lib/api.js';
import { PageHeader, Loading, Empty, Badge, ConfirmDialog, useToast } from '../components/ui.jsx';
import CustomerForm from '../components/CustomerForm.jsx';
import VehicleForm from '../components/VehicleForm.jsx';
import { useAuth } from '../lib/auth.jsx';

const LEVEL_LABEL = { silver: 'Argent', gold: 'Or', platinum: 'Platine', black: 'Noire' };

function Section({ title, action, children }) {
  return (
    <section className="card">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
        <h2 className="text-sm font-semibold text-navy">{title}</h2>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

export default function CustomerDetail() {
  const { id } = useParams();
  const toast = useToast();
  const { can } = useAuth();
  const [customer, setCustomer] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [vehicleDialog, setVehicleDialog] = useState({ open: false, vehicle: null });
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { customer: c } = await api(`/api/customers/${id}`);
      setCustomer(c);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const toggleArchive = async () => {
    setBusy(true);
    try {
      const archive = !customer.is_archived;
      await api(`/api/customers/${id}/archive`, { method: 'POST', body: { archived: archive } });
      toast(archive ? 'Client archivé.' : 'Client réactivé.');
      setConfirmArchive(false);
      await load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (loading && !customer) return <Loading />;
  if (error) {
    return (
      <>
        <Link to="/clients" className="mb-4 inline-flex items-center gap-1 text-sm text-royal hover:underline"><ArrowLeft className="h-4 w-4" /> Clients</Link>
        <div role="alert" className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      </>
    );
  }
  if (!customer) return null;

  const activeVehicles = customer.vehicles.filter((v) => !v.is_archived);
  const primaryPhone = customer.phones.find((p) => p.is_primary) || customer.phones[0];

  return (
    <>
      <Link to="/clients" className="mb-3 inline-flex items-center gap-1 text-sm text-royal hover:underline">
        <ArrowLeft className="h-4 w-4" /> Retour aux clients
      </Link>
      <PageHeader
        title={customer.display_name}
        subtitle={`Code client ${customer.customer_code}${customer.is_archived ? ' · archivé' : ''}`}
        actions={(
          <>
            {can('customer.manage') && (
              <button type="button" className="btn-ghost" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> Modifier</button>
            )}
            {can('customer.archive') && (
              <button type="button" className="btn-ghost" onClick={() => setConfirmArchive(true)}>
                {customer.is_archived ? <><ArchiveRestore className="h-4 w-4" /> Réactiver</> : <><Archive className="h-4 w-4" /> Archiver</>}
              </button>
            )}
          </>
        )}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-1">
          <Section title="Coordonnées">
            <ul className="space-y-3 text-sm text-slate-700">
              {customer.phones.map((p) => (
                <li key={p.number} className="flex items-center gap-2">
                  <Phone className="h-4 w-4 text-slate-400" />
                  <span>{formatPhone(p.number)}</span>
                  <span className="text-xs text-slate-400">{p.label}{p.is_primary ? ' · principal' : ''}</span>
                </li>
              ))}
              {customer.email && <li className="flex items-center gap-2"><Mail className="h-4 w-4 text-slate-400" />{customer.email}</li>}
              {(customer.address_line || customer.city) && (
                <li className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 text-slate-400" />
                  <span>{[customer.address_line, customer.city, customer.province, customer.postal_code].filter(Boolean).join(', ')}</span>
                </li>
              )}
              <li className="text-xs text-slate-400">Langue : {customer.language === 'en' ? 'English' : 'Français'}{customer.gender ? ` · ${customer.gender}` : ''}</li>
            </ul>
            {customer.notes && <p className="mt-4 rounded-md bg-slate-50 p-3 text-sm text-slate-600">{customer.notes}</p>}
            {!primaryPhone && <p className="mt-3 text-xs text-red-600">Aucun téléphone enregistré.</p>}
          </Section>

          <Section title="Fidélité">
            <div className="flex items-end justify-between">
              <div>
                <div className="text-3xl font-semibold text-navy">{customer.points_balance.toFixed(2)} <span className="text-sm font-normal text-slate-500">points</span></div>
                <div className="mt-1 text-xs text-slate-500">Niveau : {LEVEL_LABEL[customer.loyalty_level] || customer.loyalty_level}</div>
              </div>
              <Badge tone="orange">{LEVEL_LABEL[customer.loyalty_level] || 'Argent'}</Badge>
            </div>
            <p className="mt-3 text-xs text-slate-400">Les points sont gagnés à la facturation (phase 8).</p>
          </Section>
        </div>

        <div className="space-y-6 lg:col-span-2">
          <Section
            title={`Véhicules (${activeVehicles.length})`}
            action={can('customer.manage') && (
              <button type="button" className="btn-primary !py-1.5" onClick={() => setVehicleDialog({ open: true, vehicle: null })}>
                <Plus className="h-4 w-4" /> Ajouter un véhicule
              </button>
            )}
          >
            {customer.vehicles.length === 0 && (
              <Empty title="Aucun véhicule enregistré.">Ajoutez le premier véhicule de ce client.</Empty>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              {customer.vehicles.map((v) => (
                <div key={v.id} className={`rounded-md border p-4 ${v.is_archived ? 'border-slate-200 bg-slate-50 opacity-70' : 'border-slate-200'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Car className="h-5 w-5 text-royal" />
                      <div>
                        <div className="font-medium text-navy">{[v.make, v.model].filter(Boolean).join(' ')} {v.model_year || ''}</div>
                        <div className="text-xs text-slate-500">{v.color || 'Couleur non précisée'}</div>
                      </div>
                    </div>
                    {v.is_archived && <Badge>Archivé</Badge>}
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600">
                    <dt className="text-slate-400">Plaque</dt><dd className="font-mono">{v.plate || '—'}</dd>
                    <dt className="text-slate-400">Kilométrage</dt><dd>{v.mileage != null ? `${Number(v.mileage).toLocaleString('fr-CA')} km` : '—'}</dd>
                    <dt className="text-slate-400">VIN</dt><dd className="font-mono break-all">{v.vin || '—'}</dd>
                    <dt className="text-slate-400">Moteur</dt><dd>{v.engine || '—'}</dd>
                  </dl>
                  {can('customer.manage') && (
                    <button type="button" className="mt-3 text-xs font-medium text-royal hover:underline" onClick={() => setVehicleDialog({ open: true, vehicle: v })}>
                      Modifier le véhicule
                    </button>
                  )}
                </div>
              ))}
            </div>
          </Section>

          <Section title={`Réparations (${customer.work_orders.length})`}>
            {customer.work_orders.length === 0
              ? <Empty title="Aucune réparation.">Les bons de travail apparaîtront ici (phase 5).</Empty>
              : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {customer.work_orders.map((w) => (
                    <li key={w.id} className="flex justify-between py-2"><span>{w.number}</span><span>{w.make} {w.model}</span></li>
                  ))}
                </ul>
              )}
          </Section>

          <Section title={`Factures (${customer.invoices.length})`}>
            {customer.invoices.length === 0
              ? <Empty title="Aucune facture.">Les factures apparaîtront ici (phase 8).</Empty>
              : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {customer.invoices.map((i) => (
                    <li key={i.id} className="flex justify-between py-2">
                      <span>{i.number} · {formatDate(i.issued_at)}</span>
                      <span>{money(i.total)} · reste {money(i.balance_due)}</span>
                    </li>
                  ))}
                </ul>
              )}
          </Section>
        </div>
      </div>

      <CustomerForm open={editing} customer={customer} onClose={() => setEditing(false)} onSaved={() => load()} />
      <VehicleForm
        open={vehicleDialog.open}
        customerId={customer.id}
        vehicle={vehicleDialog.vehicle}
        onClose={() => setVehicleDialog({ open: false, vehicle: null })}
        onSaved={() => load()}
      />
      <ConfirmDialog
        open={confirmArchive}
        busy={busy}
        danger={!customer.is_archived}
        title={customer.is_archived ? 'Réactiver ce client ?' : 'Archiver ce client ?'}
        message={customer.is_archived
          ? 'Le client réapparaîtra dans la liste active.'
          : 'Le client sera retiré de la liste active. Son historique est conservé et il reste consultable avec « Afficher les archivés ».'}
        confirmLabel={customer.is_archived ? 'Réactiver' : 'Archiver'}
        onConfirm={toggleArchive}
        onCancel={() => setConfirmArchive(false)}
      />
    </>
  );
}
