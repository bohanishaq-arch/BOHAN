import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Loader2, Lock } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [employeeNo, setEmployeeNo] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!employeeNo.trim() || !pin) {
      setError('Entrez votre numéro d\'employé et votre NIP.');
      return;
    }
    setBusy(true);
    try {
      await login(employeeNo.trim(), pin);
      navigate(location.state?.from || '/', { replace: true });
    } catch (err) {
      setError(err.message);
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center text-white">
          <div className="text-4xl font-bold tracking-tight">BIT<span className="text-orange">'mec</span></div>
          <div className="mt-1 text-xs uppercase tracking-widest text-slate-400">Gestion automobile</div>
        </div>
        <form onSubmit={submit} className="card space-y-4 p-6" noValidate>
          <h1 className="text-lg font-semibold text-navy">Ouvrir une session</h1>
          <div>
            <label className="label" htmlFor="employee-no">Numéro d'employé</label>
            <input id="employee-no" autoFocus autoComplete="username" value={employeeNo} onChange={(e) => setEmployeeNo(e.target.value)} placeholder="ex. E001" className="w-full uppercase" />
          </div>
          <div>
            <label className="label" htmlFor="pin">NIP</label>
            <input id="pin" type="password" inputMode="numeric" autoComplete="current-password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} className="w-full tracking-[0.4em]" />
          </div>
          {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <button type="submit" disabled={busy} className="btn-accent w-full">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
            Se connecter
          </button>
        </form>
      </div>
    </div>
  );
}
