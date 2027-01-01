/* ==========================================================================
   SetPoint — Tarjeta de sincronización en la nube (Supabase)
   --------------------------------------------------------------------------
   Tres estados visuales según la configuración y la sesión:
   1) Sin URL/clave: formulario de configuración inicial.
   2) Configurado pero sin sesión: acceso / creación de cuenta.
   3) Con sesión: estado, métricas, sincronización manual y cierre de sesión.
   ========================================================================== */

import {
  CircleCheck,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  LoaderCircle,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  Save,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import { cloudSync, type CloudState } from '../services/cloud/engine';
import { DEFAULT_CLOUD_ANON_KEY, DEFAULT_CLOUD_URL } from '../services/cloud/config';
import { useToast } from '../ui/feedback';
import { useSettings } from '../ui/hooks';

/* Suscripción estable al store externo del motor. */
function subscribeCloud(onChange: () => void): () => void {
  return cloudSync.subscribe(onChange);
}
function getCloudState(): CloudState {
  return cloudSync.getState();
}

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'todavía no se ha sincronizado';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' });
}

/* ------------------------------ Subcomponentes ---------------------------- */

function StatusBadge({ phase, hasEmail }: { phase: CloudState['phase']; hasEmail: boolean }) {
  // Si el motor conserva el correo pero getSession falló por falta de red,
  // se muestra como “Sin conexión” y no como “Sin sesión”.
  const effectivePhase: CloudState['phase'] =
    phase === 'signed-out' && hasEmail ? 'offline' : phase;

  const config: Record<CloudState['phase'], { label: string; tone: string }> = {
    unconfigured: { label: 'Sin configurar', tone: 'is-off' },
    'signed-out': { label: 'Sin sesión', tone: 'is-off' },
    offline: { label: 'Sin conexión', tone: 'is-off' },
    idle: { label: 'Conectado', tone: 'is-ok' },
    syncing: { label: 'Sincronizando', tone: 'is-busy' },
    error: { label: 'Atención', tone: 'is-err' },
  };
  const item = config[effectivePhase];
  return (
    <span className={`cloud-badge cloud-badge--${item.tone}`}>
      <span className={`cloud-dot ${item.tone}`} aria-hidden="true" />
      {item.label}
    </span>
  );
}

function SecretInput({
  id,
  label,
  value,
  onChange,
  placeholder,
  autoComplete,
  hint,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  hint?: string;
  disabled?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <div className="cloud-secret">
        <input
          id={id}
          className="input"
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          disabled={disabled}
        />
        <button
          type="button"
          className="cloud-secret-toggle"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Ocultar el texto' : 'Mostrar el texto'}
          title={visible ? 'Ocultar' : 'Mostrar'}
          disabled={disabled}
        >
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
      {hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  );
}

/* --------------------------- 1) Configuración ---------------------------- */

function ConfigForm() {
  const toast = useToast();
  const [url, setUrl] = useState('');
  const [anonKey, setAnonKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!url.trim() || !anonKey.trim()) {
      setError('Completa la URL del proyecto y la clave anónima antes de guardar.');
      return;
    }

    setBusy(true);
    try {
      await cloudSync.saveConfig(url, anonKey);
      // “Activar”: pone en cola todos los documentos existentes para que el
      // primer inicio de sesión los suba (carga inicial del primer celular).
      await cloudSync.setEnabled(true);
      toast.success('Conexión guardada. Ahora inicia sesión con tu cuenta.');
      setAnonKey('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la configuración.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="cloud-form" onSubmit={handleSubmit} noValidate>
      <p className="cloud-intro">
        <Cloud size={18} className="cloud-intro-icon" aria-hidden="true" />
        <span>
          <strong>Modo local activo.</strong> Puedes usar SetPoint sin configurar nada. Para compartir datos
          entre dos celulares, crea un proyecto Supabase gratuito (guía paso a paso en{' '}
          <code>supabase/README.md</code>) y pega aquí la URL y la clave anónima.
        </span>
      </p>

      <div className="cloud-grid">
        <div className="field">
          <label className="field-label" htmlFor="cloud-url">
            URL del proyecto
          </label>
          <input
            id="cloud-url"
            className="input"
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://xxxx.supabase.co"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setError(null);
            }}
            disabled={busy}
          />
          <p className="field-hint">La encuentras en Project Settings → API (o Data API) → Project URL.</p>
        </div>

        <SecretInput
          id="cloud-anon-key"
          label="Clave anónima (anon / public)"
          value={anonKey}
          onChange={(v) => {
            setAnonKey(v);
            setError(null);
          }}
          placeholder="Pega aquí la clave pública del proyecto"
          autoComplete="off"
          hint="Es la clave pública del cliente, normalmente empieza con eyJ… No uses la clave service_role."
          disabled={busy}
        />
      </div>

      {error ? (
        <div className="cloud-error" role="alert">
          <TriangleAlert size={16} aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="cloud-actions">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
          {busy ? <LoaderCircle size={16} className="cloud-spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}
          {busy ? 'Guardando…' : 'Guardar y activar'}
        </button>
      </div>
    </form>
  );
}

/* ----------------------------- 2) Acceso ---------------------------------- */

function AuthForm() {
  const toast = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [signInBusy, setSignInBusy] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);

  const [signUpEmail, setSignUpEmail] = useState('');
  const [signUpPassword, setSignUpPassword] = useState('');
  const [signUpBusy, setSignUpBusy] = useState(false);
  const [signUpError, setSignUpError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setSignInError(null);
    if (!email.trim() || !password) {
      setSignInError('Ingresa tu correo y tu contraseña.');
      return;
    }
    setSignInBusy(true);
    try {
      await cloudSync.signIn(email, password);
      toast.success('Sesión iniciada. Tus datos se están sincronizando.');
      setPassword('');
    } catch (err) {
      setSignInError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setSignInBusy(false);
    }
  };

  const handleSignUp = async (e: FormEvent) => {
    e.preventDefault();
    setSignUpError(null);
    setConfirmation(null);

    if (!signUpEmail.trim() || signUpPassword.length < 6) {
      setSignUpError('Usa un correo válido y una contraseña de al menos 6 caracteres.');
      return;
    }

    setSignUpBusy(true);
    try {
      const result = await cloudSync.signUp(signUpEmail, signUpPassword);
      if (result.needsConfirmation) {
        setConfirmation(
          'Cuenta creada. Si Supabase pide confirmación por correo, revisa la bandeja (y spam) y confirma antes de iniciar sesión. También puedes desactivar la confirmación de correo en el panel para uso familiar.'
        );
        toast.success('Cuenta creada. Revisa la confirmación si es necesaria.');
      } else {
        toast.success('Cuenta creada y sesión iniciada.');
      }
      setSignUpPassword('');
    } catch (err) {
      setSignUpError(err instanceof Error ? err.message : 'No se pudo crear la cuenta.');
    } finally {
      setSignUpBusy(false);
    }
  };

  return (
    <div className="cloud-auth">
      <form className="cloud-form" onSubmit={handleSignIn} noValidate>
        <div className="cloud-grid">
          <div className="field">
            <label className="field-label" htmlFor="cloud-email">
              Correo electrónico
            </label>
            <div className="cloud-input-icon">
              <Mail size={16} aria-hidden="true" />
              <input
                id="cloud-email"
                className="input"
                type="email"
                inputMode="email"
                autoComplete="username"
                placeholder="mamá@ejemplo.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setSignInError(null);
                }}
                disabled={signInBusy}
              />
            </div>
          </div>

          <SecretInput
            id="cloud-password"
            label="Contraseña"
            value={password}
            onChange={(v) => {
              setPassword(v);
              setSignInError(null);
            }}
            placeholder="Tu contraseña"
            autoComplete="current-password"
            disabled={signInBusy}
          />
        </div>

        {signInError ? (
          <div className="cloud-error" role="alert">
            <TriangleAlert size={16} aria-hidden="true" />
            <span>{signInError}</span>
          </div>
        ) : null}

        <div className="cloud-actions">
          <button type="submit" className="btn btn-primary btn-sm" disabled={signInBusy}>
            {signInBusy ? (
              <LoaderCircle size={16} className="cloud-spin" aria-hidden="true" />
            ) : (
              <LogIn size={16} aria-hidden="true" />
            )}
            {signInBusy ? 'Entrando…' : 'Iniciar sesión'}
          </button>
        </div>
      </form>

      <details className="cloud-details">
        <summary>Crear cuenta nueva</summary>
        <form className="cloud-form cloud-details-body" onSubmit={handleSignUp} noValidate>
          <p className="cloud-hint">
            Para dos administradores (por ejemplo, la mamá y el usuario principal) también es posible crear
            cada cuenta directamente en el panel de Supabase: Authentication → Users → Add user, activando
            “Auto Confirm User”.
          </p>

          <div className="cloud-grid">
            <div className="field">
              <label className="field-label" htmlFor="cloud-signup-email">
                Correo de la cuenta nueva
              </label>
              <input
                id="cloud-signup-email"
                className="input"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="nueva-cuenta@ejemplo.com"
                value={signUpEmail}
                onChange={(e) => {
                  setSignUpEmail(e.target.value);
                  setSignUpError(null);
                }}
                disabled={signUpBusy}
              />
            </div>

            <SecretInput
              id="cloud-signup-password"
              label="Contraseña (mínimo 6 caracteres)"
              value={signUpPassword}
              onChange={(v) => {
                setSignUpPassword(v);
                setSignUpError(null);
              }}
              placeholder="Crea una contraseña"
              autoComplete="new-password"
              disabled={signUpBusy}
            />
          </div>

          {signUpError ? (
            <div className="cloud-error" role="alert">
              <TriangleAlert size={16} aria-hidden="true" />
              <span>{signUpError}</span>
            </div>
          ) : null}

          {confirmation ? (
            <div className="cloud-confirm" role="status">
              <CircleCheck size={16} aria-hidden="true" />
              <span>{confirmation}</span>
            </div>
          ) : null}

          <div className="cloud-actions">
            <button type="submit" className="btn btn-secondary btn-sm" disabled={signUpBusy}>
              {signUpBusy ? <LoaderCircle size={16} className="cloud-spin" aria-hidden="true" /> : null}
              {signUpBusy ? 'Creando cuenta…' : 'Crear cuenta'}
            </button>
          </div>
        </form>
      </details>
    </div>
  );
}

/* ----------------------------- 3) Sesión ---------------------------------- */

function SessionPanel({ cloud }: { cloud: CloudState }) {
  const toast = useToast();
  const [syncBusy, setSyncBusy] = useState(false);
  const [signOutBusy, setSignOutBusy] = useState(false);

  const isSyncing = cloud.phase === 'syncing' || syncBusy;

  const dotTone =
    cloud.phase === 'idle'
      ? 'is-ok'
      : cloud.phase === 'syncing'
        ? 'is-busy'
        : cloud.phase === 'error'
          ? 'is-err'
          : 'is-off';

  const handleSync = async () => {
    if (cloudSync.getState().phase === 'syncing') return;
    setSyncBusy(true);
    try {
      await cloudSync.syncNow();
      const finalState = cloudSync.getState();
      if (finalState.phase === 'error') {
        toast.error(finalState.lastError ?? 'No se pudo completar la sincronización.');
      } else if (finalState.phase === 'offline') {
        toast.error('Sin conexión. Los cambios se enviarán cuando vuelva Internet.');
      } else {
        toast.success('Datos sincronizados con la nube.');
      }
    } finally {
      setSyncBusy(false);
    }
  };

  const handleSignOut = async () => {
    setSignOutBusy(true);
    try {
      await cloudSync.signOut();
      toast.success('Sesión cerrada. Tus datos y cambios pendientes se conservan.');
    } catch {
      toast.error('No se pudo cerrar la sesión. Inténtalo de nuevo.');
    } finally {
      setSignOutBusy(false);
    }
  };

  const [pwNew, setPwNew] = useState('');
  const [pwConfirm, setPwConfirm] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwOk, setPwOk] = useState(false);

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwOk(false);
    if (pwNew.length < 6) {
      setPwError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (pwNew !== pwConfirm) {
      setPwError('La confirmación no coincide con la contraseña nueva.');
      return;
    }
    setPwBusy(true);
    try {
      await cloudSync.changePassword(pwNew);
      setPwNew('');
      setPwConfirm('');
      setPwOk(true);
      toast.success('Contraseña cambiada. Guárdala en un lugar seguro.');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'No se pudo cambiar la contraseña.');
    } finally {
      setPwBusy(false);
    }
  };

  return (
    <div className="cloud-session">
      <div className="cloud-account">
        <span className="cloud-account-icon" aria-hidden="true">
          <Mail size={16} />
        </span>
        <div className="cloud-account-text">
          <strong>{cloud.email ?? 'Cuenta conectada'}</strong>
          <span>Sincronización entre dispositivos</span>
        </div>
      </div>

      <div className="cloud-status" aria-live="polite">
        <span className={`cloud-dot ${dotTone}`} aria-hidden="true" />
        <div className="cloud-status-text">
          {cloud.phase === 'syncing' ? (
            <>
              <strong>Sincronizando…</strong>
              <span>Enviando y recibiendo cambios de los dispositivos.</span>
            </>
          ) : cloud.phase === 'idle' ? (
            <>
              <strong>Sincronizado</strong>
              <span>Última sincronización: {formatSyncTime(cloud.lastSyncAt)}.</span>
            </>
          ) : cloud.phase === 'offline' ? (
            <>
              <strong>Sin conexión</strong>
              <span>
                Los cambios quedan guardados en este dispositivo y se envían solos al volver Internet.
              </span>
            </>
          ) : cloud.phase === 'error' ? (
            <>
              <strong>No se pudo sincronizar</strong>
              <span>La app sigue funcionando sin Internet. Revisa el mensaje inferior.</span>
            </>
          ) : (
            <>
              <strong>Esperando conexión</strong>
              <span>Se reintentará la sincronización automáticamente en unos segundos.</span>
            </>
          )}
        </div>
      </div>

      {cloud.phase === 'error' && cloud.lastError ? (
        <div className="cloud-error" role="alert">
          <TriangleAlert size={16} aria-hidden="true" />
          <span>{cloud.lastError}</span>
        </div>
      ) : null}

      <div className="cloud-metrics">
        <span className="cloud-metric">
          Cambios pendientes: <strong>{cloud.pending}</strong>
        </span>
        {cloud.conflictCount > 0 ? (
          <span className="cloud-metric">
            Conflictos resueltos: <strong>{cloud.conflictCount}</strong>
          </span>
        ) : null}
      </div>

      <div className="cloud-actions">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleSync()} disabled={isSyncing}>
          <RefreshCw size={15} className={isSyncing ? 'cloud-spin' : undefined} aria-hidden="true" />
          {isSyncing ? 'Sincronizando…' : 'Sincronizar ahora'}
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => void handleSignOut()}
          disabled={signOutBusy || isSyncing}
        >
          <LogOut size={15} aria-hidden="true" />
          {signOutBusy ? 'Cerrando…' : 'Cerrar sesión'}
        </button>
      </div>

      <details className="cloud-details">
        <summary>Cambiar contraseña</summary>
        <form className="cloud-form" onSubmit={(e) => void handleChangePassword(e)} noValidate>
          <div className="cloud-grid">
            <SecretInput
              id="cloud-new-pass"
              label="Contraseña nueva"
              value={pwNew}
              onChange={(v) => {
                setPwNew(v);
                setPwError(null);
                setPwOk(false);
              }}
              placeholder="Mínimo 6 caracteres"
              autoComplete="new-password"
              disabled={pwBusy}
            />
            <SecretInput
              id="cloud-confirm-pass"
              label="Confirmar contraseña"
              value={pwConfirm}
              onChange={(v) => {
                setPwConfirm(v);
                setPwError(null);
                setPwOk(false);
              }}
              placeholder="Repite la contraseña nueva"
              autoComplete="new-password"
              disabled={pwBusy}
            />
          </div>

          {pwError ? (
            <div className="cloud-error" role="alert">
              <TriangleAlert size={16} aria-hidden="true" />
              <span>{pwError}</span>
            </div>
          ) : null}
          {pwOk ? (
            <div className="cloud-confirm" role="status">
              <CircleCheck size={16} aria-hidden="true" />
              <span>Contraseña cambiada. Tu sesión sigue iniciada en este dispositivo.</span>
            </div>
          ) : null}

          <div className="cloud-actions">
            <button type="submit" className="btn btn-secondary btn-sm" disabled={pwBusy || !pwNew || !pwConfirm}>
              {pwBusy ? (
                <LoaderCircle size={15} className="cloud-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck size={15} aria-hidden="true" />
              )}
              {pwBusy ? 'Cambiando…' : 'Cambiar contraseña'}
            </button>
          </div>
        </form>
      </details>

      <p className="cloud-hint cloud-footnote">
        <ShieldCheck size={14} aria-hidden="true" />
        <span>Tus datos siguen funcionando sin Internet. La sincronización es automática con Wi-Fi o datos móviles.</span>
      </p>
    </div>
  );
}

/* ------------------------------- Tarjeta ---------------------------------- */

export function CloudSyncCard() {
  const settings = useSettings();
  const cloud = useSyncExternalStore(subscribeCloud, getCloudState);

  useEffect(() => {
    void cloudSync.bootstrap();
  }, []);

  // Configurado si la persona guardó sus valores o si la app ya trae los
  // públicos integrados (caso normal: solo hay que iniciar sesión una vez).
  const configured =
    Boolean(settings?.cloudUrl && settings?.cloudAnonKey) ||
    Boolean(DEFAULT_CLOUD_URL && DEFAULT_CLOUD_ANON_KEY);
  const headerOff = !configured || !cloud.email || cloud.phase === 'offline';

  return (
    <section className="card cloud-card" data-cloud-phase={cloud.phase} aria-label="Sincronización en la nube">
      <header className="cloud-head">
        <span className={`cloud-head-icon${headerOff ? ' is-off' : ''}`} aria-hidden="true">
          {headerOff ? <CloudOff size={21} /> : <Cloud size={21} />}
        </span>
        <div className="cloud-head-copy">
          <span className="eyebrow">Nube y respaldo</span>
          <h2 className="card-title">Sincronización en la nube</h2>
        </div>
        <StatusBadge phase={cloud.phase} hasEmail={Boolean(cloud.email)} />
      </header>

      {!settings ? (
        <p className="cloud-hint cloud-loading">
          <LoaderCircle size={15} className="cloud-spin" aria-hidden="true" />
          Cargando configuración…
        </p>
      ) : !configured ? (
        <ConfigForm />
      ) : !cloud.email ? (
        <AuthForm />
      ) : (
        <SessionPanel cloud={cloud} />
      )}
    </section>
  );
}

export default CloudSyncCard;
