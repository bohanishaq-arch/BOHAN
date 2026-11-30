import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Customers from './pages/Customers.jsx';
import CustomerDetail from './pages/CustomerDetail.jsx';
import Settings from './pages/Settings.jsx';
import Employees from './pages/Employees.jsx';
import { Loading, PageHeader, Empty } from './components/ui.jsx';

function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-10"><Loading label="Ouverture de la session…" /></div>;
  if (!user) return <Navigate to="/connexion" replace />;
  return children;
}

function RequirePermission({ permission, children }) {
  const { can } = useAuth();
  if (!can(permission)) {
    return (
      <Empty title="Accès refusé">Votre rôle ne donne pas accès à cette page.</Empty>
    );
  }
  return children;
}

function NotFound() {
  return (
    <>
      <PageHeader title="Page introuvable" />
      <Empty title="Cette page n'existe pas.">Utilisez le menu à gauche pour revenir au tableau de bord.</Empty>
    </>
  );
}

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-10"><Loading label="Chargement…" /></div>;

  return (
    <Routes>
      <Route path="/connexion" element={user ? <Navigate to="/" replace /> : <Login />} />
      <Route
        element={(
          <Protected>
            <Layout />
          </Protected>
        )}
      >
        <Route index element={<Dashboard />} />
        <Route path="clients" element={<Customers />} />
        <Route path="clients/:id" element={<CustomerDetail />} />
        <Route path="parametres" element={<RequirePermission permission="settings.manage"><Settings /></RequirePermission>} />
        <Route path="equipe" element={<RequirePermission permission="employee.manage"><Employees /></RequirePermission>} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
