import '@fontsource-variable/plus-jakarta-sans';
import './styles.css';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { loadSettings } from './db/db';
import { registerSyncHooks } from './services/cloud/hooks';
import { isPinEnabled } from './services/settingsService';
import { FatalErrorScreen } from './ui/AppShell';
import { ConfirmProvider, ToastProvider } from './ui/feedback';
import { LockScreen } from './ui/LockScreen';

const UNLOCK_KEY = 'setpoint-unlocked';

type BootState =
  | { status: 'loading' }
  | { status: 'ready'; pinRequired: boolean }
  | { status: 'error'; message: string };

function SplashScreen() {
  return (
    <div className="splash-screen">
      <div className="splash-card">
        <span className="loading-ball" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="1.8">
            <circle cx="12" cy="12" r="10" />
            <path d="M12 2a14 14 0 0 1 0 20M2 12a14 14 0 0 1 20 0M12 2a14 14 0 0 0 0 20" />
          </svg>
        </span>
        <h1>SetPoint</h1>
        <p>Preparando tu jornada…</p>
      </div>
    </div>
  );
}

function Root() {
  const [boot, setBoot] = useState<BootState>({ status: 'loading' });
  const [unlocked, setUnlocked] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const settings = await loadSettings();
        if (cancelled) return;
        // Sincronización automática al abrir la app (carga diferida: no bloquea
        // el arranque ni el bloqueo por PIN). Si ya hay sesión guardada, el
        // motor la restaura y sincroniza solo.
        void import('./services/cloud/engine')
          .then((m) => m.cloudSync.bootstrap())
          .catch(() => undefined);
        const pinRequired = isPinEnabled(settings);
        let alreadyUnlocked = false;
        try {
          alreadyUnlocked = sessionStorage.getItem(UNLOCK_KEY) === '1';
        } catch {
          alreadyUnlocked = false;
        }
        setUnlocked(!pinRequired || alreadyUnlocked);
        setBoot({ status: 'ready', pinRequired });
      } catch (e) {
        if (cancelled) return;
        setBoot({
          status: 'error',
          message: e instanceof Error ? e.message : 'Error desconocido al abrir la base de datos local.',
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (boot.status === 'loading') return <SplashScreen />;
  if (boot.status === 'error') return <FatalErrorScreen message={boot.message} />;
  if (!unlocked) return <LockScreen onUnlock={() => setUnlocked(true)} />;

  return <App />;
}

try {
  // La cola de sincronización solo captura cuando el usuario activa la nube;
  // registrar los hooks desde el arranque garantiza no perder cambios.
  registerSyncHooks();
} catch {
  // La sincronización es opcional y no debe impedir el arranque.
}

try {
  registerSW({ immediate: true });
} catch {
  // El registro del service worker es opcional (p. ej. en navegadores sin soporte).
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <ConfirmProvider>
        <Root />
      </ConfirmProvider>
    </ToastProvider>
  </StrictMode>
);
