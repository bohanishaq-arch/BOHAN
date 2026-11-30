import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate, useSearchParams } from 'react-router-dom';
import { LayoutDashboard, Users, Settings, UserCog, LogOut, Search, Clock, Wrench, ClipboardList, Package, Receipt, Timer, CalendarDays, Monitor } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';

const linkBase = 'flex items-center gap-3 rounded-md px-3 py-2 text-sm transition';
const linkActive = 'bg-royal text-white';
const linkIdle = 'text-slate-300 hover:bg-navy-700 hover:text-white';

/** Modules du guide. Ceux qui ne sont pas encore construits sont affichés désactivés, sans action. */
const UPCOMING = [
  { label: 'Rendez-vous', icon: CalendarDays, phase: 'Phase 3' },
  { label: 'Estimations', icon: ClipboardList, phase: 'Phase 4' },
  { label: 'Bons de travail', icon: Wrench, phase: 'Phase 5' },
  { label: 'Station technicien', icon: Timer, phase: 'Phase 7' },
  { label: 'Pièces', icon: Package, phase: 'Phase 6' },
  { label: 'Factures', icon: Receipt, phase: 'Phase 8' },
  { label: 'File sans rendez-vous', icon: Monitor, phase: 'Phase 9' },
];

function GlobalSearch() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [value, setValue] = useState(params.get('q') || '');
  useEffect(() => { setValue(params.get('q') || ''); }, [params]);
  const submit = (e) => {
    e.preventDefault();
    const q = value.trim();
    navigate(q ? `/clients?q=${encodeURIComponent(q)}` : '/clients');
  };
  return (
    <form onSubmit={submit} className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
      <input
        aria-label="Recherche rapide"
        placeholder="Nom, code client, téléphone, plaque, VIN…"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="w-full pl-9"
      />
    </form>
  );
}

export default function Layout() {
  const { user, can, logout } = useAuth();
  const navigate = useNavigate();
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/connexion', { replace: true });
  };

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col bg-navy text-white">
        <div className="border-b border-navy-700 px-5 py-5">
          <div className="text-xl font-bold tracking-tight">
            BIT<span className="text-orange">'mec</span>
          </div>
          <div className="mt-0.5 text-[11px] uppercase tracking-widest text-slate-400">Gestion automobile</div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Menu principal">
          <NavLink to="/" end className={({ isActive }) => `${linkBase} ${isActive ? linkActive : linkIdle}`}>
            <LayoutDashboard className="h-4 w-4" /> Accueil
          </NavLink>
          <NavLink to="/clients" className={({ isActive }) => `${linkBase} ${isActive ? linkActive : linkIdle}`}>
            <Users className="h-4 w-4" /> Clients et véhicules
          </NavLink>

          <div className="mt-4 px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Prochainement</div>
          {UPCOMING.map(({ label, icon: Icon, phase }) => (
            <div key={label} className={`${linkBase} cursor-not-allowed text-slate-500`} title={`${label} : ${phase}`}>
              <Icon className="h-4 w-4" />
              <span className="flex-1">{label}</span>
              <span className="text-[10px] uppercase text-slate-600">{phase}</span>
            </div>
          ))}

          {(can('settings.manage') || can('employee.manage')) && (
            <>
              <div className="mt-4 px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Administration</div>
              {can('settings.manage') && (
                <NavLink to="/parametres" className={({ isActive }) => `${linkBase} ${isActive ? linkActive : linkIdle}`}>
                  <Settings className="h-4 w-4" /> Paramètres du garage
                </NavLink>
              )}
              {can('employee.manage') && (
                <NavLink to="/equipe" className={({ isActive }) => `${linkBase} ${isActive ? linkActive : linkIdle}`}>
                  <UserCog className="h-4 w-4" /> Employés et NIP
                </NavLink>
              )}
            </>
          )}
        </nav>

        <div className="border-t border-navy-700 p-4">
          <div className="text-sm font-medium">{user?.full_name}</div>
          <div className="text-xs text-slate-400">{user?.employee_no} · {user?.position || user?.role_code}</div>
          <button type="button" onClick={handleLogout} className="mt-3 flex w-full items-center justify-center gap-2 rounded-md bg-orange px-3 py-2 text-sm font-medium text-white hover:bg-orange-600">
            <LogOut className="h-4 w-4" /> Déconnexion
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-4 border-b border-slate-200 bg-white px-6 py-3">
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-2 text-sm text-slate-500">
            <Clock className="h-4 w-4" />
            <span>{new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(now)}</span>
          </div>
        </header>
        <main className="flex-1 px-6 py-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
