import { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { api, formatPhone } from '../lib/api.js';
import { PageHeader, Loading, Empty, Badge } from '../components/ui.jsx';
import CustomerForm from '../components/CustomerForm.jsx';
import { useAuth } from '../lib/auth.jsx';

export default function Customers() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const showArchived = params.get('archived') === 'true';
  const [term, setTerm] = useState(q);
  const [customers, setCustomers] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => { setTerm(q); }, [q]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { customers: rows } = await api('/api/customers', { query: { q, archived: showArchived ? 'true' : 'false' } });
      setCustomers(rows);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [q, showArchived]);

  useEffect(() => { load(); }, [load]);

  const submitSearch = (e) => {
    e.preventDefault();
    const next = new URLSearchParams(params);
    if (term.trim()) next.set('q', term.trim()); else next.delete('q');
    setParams(next);
  };

  const toggleArchived = () => {
    const next = new URLSearchParams(params);
    if (showArchived) next.delete('archived'); else next.set('archived', 'true');
    setParams(next);
  };

  return (
    <>
      <PageHeader
        title="Clients et véhicules"
        subtitle={showArchived ? 'Clients archivés' : 'Clients actifs du garage'}
        actions={can('customer.manage') && (
          <button type="button" className="btn-accent" onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" /> Nouveau client
          </button>
        )}
      />

      <div className="card mb-4 flex flex-wrap items-center gap-3 p-3">
        <form onSubmit={submitSearch} className="flex flex-1 items-center gap-2" role="search">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              aria-label="Rechercher un client"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Nom, code client, téléphone (ou 4 derniers chiffres), courriel, plaque, VIN"
              className="w-full pl-9"
            />
          </div>
          <button type="submit" className="btn-primary">Rechercher</button>
          {q && <button type="button" className="btn-ghost" onClick={() => { setTerm(''); setParams(new URLSearchParams(showArchived ? { archived: 'true' } : {})); }}>Effacer</button>}
        </form>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={showArchived} onChange={toggleArchived} className="h-4 w-4" />
          Afficher les archivés
        </label>
      </div>

      {error && <div role="alert" className="mb-4 rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <div className="card overflow-hidden">
        {loading && customers === null && <Loading />}
        {customers && customers.length === 0 && (
          <Empty title={q ? `Aucun client ne correspond à « ${q} ».` : 'Aucun client pour le moment.'}>
            {can('customer.manage') && !q && 'Cliquez sur « Nouveau client » pour créer la première fiche.'}
          </Empty>
        )}
        {customers && customers.length > 0 && (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">Code</th>
                  <th className="th">Client</th>
                  <th className="th">Téléphone</th>
                  <th className="th">Courriel</th>
                  <th className="th">Ville</th>
                  <th className="th">Véhicules</th>
                  <th className="th">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {customers.map((c) => (
                  <tr key={c.id} className="cursor-pointer hover:bg-royal-50" onClick={() => navigate(`/clients/${c.id}`)}>
                    <td className="td font-mono text-xs">
                      <Link to={`/clients/${c.id}`} className="text-royal hover:underline" onClick={(e) => e.stopPropagation()}>{c.customer_code}</Link>
                    </td>
                    <td className="td font-medium text-navy">{c.display_name}</td>
                    <td className="td">{formatPhone(c.phone)}</td>
                    <td className="td">{c.email || '—'}</td>
                    <td className="td">{c.city || '—'}</td>
                    <td className="td">{c.vehicle_count}</td>
                    <td className="td">{c.is_archived ? <Badge tone="slate">Archivé</Badge> : <Badge tone="green">Actif</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <CustomerForm
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={(saved) => {
          setCreating(false);
          navigate(`/clients/${saved.id}`);
        }}
      />
    </>
  );
}
