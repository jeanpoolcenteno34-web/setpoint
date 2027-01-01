import { Lock } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { verifyPin } from '../services/settingsService';
import { BrandMark } from './AppShell';

export function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{4,6}$/.test(pin)) {
      setError('Ingresa tu PIN de 4 a 6 dígitos.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const ok = await verifyPin(pin);
      if (ok) {
        sessionStorage.setItem('setpoint-unlocked', '1');
        onUnlock();
      } else {
        setError('PIN incorrecto. Inténtalo de nuevo.');
        setPin('');
      }
    } catch {
      setError('No se pudo verificar el PIN. Inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="lock-screen">
      <form className="lock-card" onSubmit={submit}>
        <BrandMark size={56} />
        <h1>SetPoint está bloqueado</h1>
        <p>Ingresa tu PIN para continuar.</p>
        <label className="sr-only" htmlFor="lock-pin">
          PIN de acceso
        </label>
        <input
          id="lock-pin"
          className={`lock-input${error ? ' has-error' : ''}`}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          pattern="[0-9]*"
          maxLength={6}
          value={pin}
          onChange={(e) => {
            setPin(e.target.value.replace(/\D/g, '').slice(0, 6));
            if (error) setError('');
          }}
          placeholder="••••"
          autoFocus
        />
        {error && (
          <p className="lock-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
          <Lock size={18} /> {busy ? 'Verificando…' : 'Desbloquear'}
        </button>
        <p className="lock-help">
          Si olvidaste tu PIN, tendrás que borrar los datos de la aplicación en este navegador para volver a entrar
          (se perderá la información que no hayas respaldado).
        </p>
      </form>
    </div>
  );
}
