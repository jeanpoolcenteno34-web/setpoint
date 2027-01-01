import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Modal } from './Modal';

/* ----------------------------- Toasts ----------------------------- */

type ToastKind = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

interface ToastContextValue {
  toast: (message: string, kind?: ToastKind) => void;
  success: (message: string) => void;
  error: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const idRef = useRef(0);
  const timers = useRef<number[]>([]);

  const toast = useCallback((message: string, kind: ToastKind = 'success') => {
    const id = ++idRef.current;
    setItems((prev) => [...prev.slice(-2), { id, message, kind }]);
    const timer = window.setTimeout(
      () => {
        setItems((prev) => prev.filter((t) => t.id !== id));
      },
      kind === 'error' ? 4800 : 3000
    );
    timers.current.push(timer);
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      toast,
      success: (m: string) => toast(m, 'success'),
      error: (m: string) => toast(m, 'error'),
    }),
    [toast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`}>
            <span className="toast-icon" aria-hidden="true">
              {t.kind === 'success' ? (
                <CircleCheck size={18} />
              ) : t.kind === 'error' ? (
                <CircleAlert size={18} />
              ) : (
                <Info size={18} />
              )}
            </span>
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast debe usarse dentro de ToastProvider');
  return ctx;
}

/* --------------------------- Confirmaciones --------------------------- */

export interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger' | 'warning';
}

type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ opts: ConfirmOptions; resolve: (v: boolean) => void } | null>(null);

  const confirm = useCallback<ConfirmFn>(
    (opts) =>
      new Promise<boolean>((resolve) => {
        setState({ opts, resolve });
      }),
    []
  );

  const close = (result: boolean) => {
    state?.resolve(result);
    setState(null);
  };

  const opts = state?.opts;

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal
        open={Boolean(state)}
        onClose={() => close(false)}
        size="sm"
        hideClose
        className="confirm-modal"
      >
        {opts && (
          <div className="confirm-content">
            <div className={`confirm-icon tone-${opts.tone ?? 'primary'}`} aria-hidden="true">
              {opts.tone === 'danger' || opts.tone === 'warning' ? (
                <TriangleAlert size={24} />
              ) : (
                <Info size={24} />
              )}
            </div>
            <h3 className="confirm-title">{opts.title}</h3>
            {opts.message && <div className="confirm-message">{opts.message}</div>}
            <div className="confirm-actions">
              <button type="button" className="btn btn-secondary" onClick={() => close(false)}>
                {opts.cancelLabel ?? 'Cancelar'}
              </button>
              <button
                type="button"
                className={`btn ${opts.tone === 'danger' ? 'btn-danger' : opts.tone === 'warning' ? 'btn-warning' : 'btn-primary'}`}
                onClick={() => close(true)}
                autoFocus
              >
                {opts.confirmLabel ?? 'Confirmar'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm debe usarse dentro de ConfirmProvider');
  return ctx;
}
