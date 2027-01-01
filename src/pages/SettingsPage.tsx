import {
  Clock,
  DatabaseBackup,
  Download,
  KeyRound,
  Lock,
  LockOpen,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  Trophy,
  Upload,
  Wallet,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { minutesToHoursLabel } from '../domain/dates';
import { centsToInput, formatSoles, parseMoneyToCents } from '../domain/money';
import type { AppSettings } from '../domain/types';
import { validatePin } from '../domain/validation';
import { exportBackupJson, importBackup, resetAllData, validateBackup } from '../services/backupService';
import { disablePin, setPin, updateSettings } from '../services/settingsService';
import { InlineNote, LoadingBlock } from '../ui/components';
import { useConfirm, useToast } from '../ui/feedback';
import { usePlayers, useSessions, useSettings } from '../ui/hooks';

const CloudSyncCard = lazy(() => import('../components/CloudSyncCard'));

/* ------------------------------ General ------------------------------ */

function GeneralForm({ settings }: { settings: AppSettings }) {
  const { success } = useToast();
  const [rateText, setRateText] = useState(centsToInput(settings.hourlyRateCents));
  const [hoursText, setHoursText] = useState(String(settings.defaultDurationMinutes / 60).replace('.', ','));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setRateText(centsToInput(settings.hourlyRateCents));
    setHoursText(String(settings.defaultDurationMinutes / 60).replace('.', ','));
  }, [settings.hourlyRateCents, settings.defaultDurationMinutes]);

  const rateCents = parseMoneyToCents(rateText);
  const hoursNum = Number(hoursText.replace(',', '.'));
  const durationMinutes =
    Number.isFinite(hoursNum) && hoursNum >= 0.25 && hoursNum <= 12 ? Math.round(hoursNum * 60) : null;
  const suggestedCost = rateCents !== null && durationMinutes !== null ? Math.round((rateCents * durationMinutes) / 60) : null;
  const dirty =
    rateCents !== settings.hourlyRateCents || (durationMinutes !== null && durationMinutes !== settings.defaultDurationMinutes);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (rateCents === null) {
      setError('Ingresa una tarifa por hora válida (máximo 2 decimales, sin negativos).');
      return;
    }
    if (durationMinutes === null) {
      setError('La duración por defecto debe estar entre 0.25 y 12 horas (15 minutos a 12 horas).');
      return;
    }
    setBusy(true);
    try {
      await updateSettings({ hourlyRateCents: rateCents, defaultDurationMinutes: durationMinutes });
      success('Tarifa y duración por defecto actualizadas.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la configuración.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="form-stack" onSubmit={submit}>
      <div className="form-grid-2">
        <div className="field">
          <label htmlFor="set-rate">Tarifa de la cancha por hora</label>
          <div className="input-prefix">
            <span>S/</span>
            <input
              id="set-rate"
              className="input"
              inputMode="decimal"
              value={rateText}
              onChange={(e) => {
                setRateText(e.target.value);
                setError(null);
              }}
              placeholder="30.00"
              autoComplete="off"
            />
          </div>
          <p className="field-hint">Se usa para sugerir el costo al crear una sesión nueva.</p>
        </div>
        <div className="field">
          <label htmlFor="set-duration">Duración por defecto</label>
          <div className="input-unit">
            <input
              id="set-duration"
              className="input"
              type="number"
              inputMode="decimal"
              min={0.25}
              max={12}
              step={0.25}
              value={hoursText}
              onChange={(e) => {
                setHoursText(e.target.value);
                setError(null);
              }}
            />
            <span className="unit-suffix">horas</span>
          </div>
          <p className="field-hint">
            {durationMinutes !== null ? `Equivale a ${minutesToHoursLabel(durationMinutes)} (${durationMinutes} minutos).` : 'Entre 0.25 y 12 horas.'}
          </p>
        </div>
      </div>

      <p className="summary-line">
        {suggestedCost !== null && durationMinutes !== null
          ? `Vista previa para una sesión nueva: ${minutesToHoursLabel(durationMinutes)} × ${formatSoles(rateCents ?? 0)}/h = ${formatSoles(suggestedCost)}`
          : 'Completa tarifa y duración para ver el costo sugerido.'}
      </p>

      {error && (
        <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
          {error}
        </InlineNote>
      )}

      <div className="btn-row">
        <button type="submit" className="btn btn-primary" disabled={busy || !dirty}>
          <Save size={16} /> {busy ? 'Guardando…' : 'Guardar tarifa y duración'}
        </button>
        {dirty && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setRateText(centsToInput(settings.hourlyRateCents));
              setHoursText(String(settings.defaultDurationMinutes / 60).replace('.', ','));
              setError(null);
            }}
            disabled={busy}
          >
            Descartar cambios
          </button>
        )}
      </div>
    </form>
  );
}

/* --------------------------- Puntuación deportiva --------------------------- */

function PointsForm({ settings }: { settings: AppSettings }) {
  const { success } = useToast();
  const [win, setWin] = useState(String(settings.pointsWin));
  const [draw, setDraw] = useState(String(settings.pointsDraw));
  const [loss, setLoss] = useState(String(settings.pointsLoss));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setWin(String(settings.pointsWin));
    setDraw(String(settings.pointsDraw));
    setLoss(String(settings.pointsLoss));
  }, [settings.pointsWin, settings.pointsDraw, settings.pointsLoss]);

  const parsePts = (v: string): number | null => {
    if (!/^\d{1,2}$/.test(v.trim())) return null;
    const n = Number(v);
    return Number.isInteger(n) && n >= 0 && n <= 20 ? n : null;
  };

  const w = parsePts(win);
  const d = parsePts(draw);
  const l = parsePts(loss);
  const dirty = w !== settings.pointsWin || d !== settings.pointsDraw || l !== settings.pointsLoss;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (w === null || d === null || l === null) {
      setError('Cada valor debe ser un número entero entre 0 y 20.');
      return;
    }
    setBusy(true);
    try {
      await updateSettings({ pointsWin: w, pointsDraw: d, pointsLoss: l });
      success('Puntuación deportiva actualizada para las próximas sesiones.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la puntuación.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="form-stack" onSubmit={submit}>
      <div className="points-grid">
        <div className="field">
          <label htmlFor="pts-win">Victoria</label>
          <div className="input-unit">
            <input
              id="pts-win"
              className="input"
              type="number"
              inputMode="numeric"
              min={0}
              max={20}
              step={1}
              value={win}
              onChange={(e) => {
                setWin(e.target.value);
                setError(null);
              }}
            />
            <span className="unit-suffix">pts</span>
          </div>
        </div>
        <div className="field">
          <label htmlFor="pts-draw">Empate</label>
          <div className="input-unit">
            <input
              id="pts-draw"
              className="input"
              type="number"
              inputMode="numeric"
              min={0}
              max={20}
              step={1}
              value={draw}
              onChange={(e) => {
                setDraw(e.target.value);
                setError(null);
              }}
            />
            <span className="unit-suffix">pts</span>
          </div>
        </div>
        <div className="field">
          <label htmlFor="pts-loss">Derrota</label>
          <div className="input-unit">
            <input
              id="pts-loss"
              className="input"
              type="number"
              inputMode="numeric"
              min={0}
              max={20}
              step={1}
              value={loss}
              onChange={(e) => {
                setLoss(e.target.value);
                setError(null);
              }}
            />
            <span className="unit-suffix">pts</span>
          </div>
        </div>
      </div>

      <InlineNote tone="info" icon={<Trophy size={18} />}>
        Estos puntos se guardan dentro de cada sesión en el momento de crearla. Cambiarlos aquí solo afecta a las
        sesiones nuevas: las anteriores conservan su propia puntuación y sus estadísticas no se alteran.
      </InlineNote>

      {error && (
        <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
          {error}
        </InlineNote>
      )}

      <div className="btn-row">
        <button type="submit" className="btn btn-primary" disabled={busy || !dirty}>
          <Save size={16} /> {busy ? 'Guardando…' : 'Guardar puntuación'}
        </button>
      </div>
    </form>
  );
}

/* --------------------------------- PIN --------------------------------- */

function PinSection({ settings }: { settings: AppSettings }) {
  const { success } = useToast();
  const enabled = Boolean(settings.pinHash);

  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'disable' | null>(null);

  useEffect(() => {
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setError(null);
  }, [enabled]);

  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6);

  const submitPin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const pinErr = validatePin(newPin);
    if (pinErr) {
      setError(pinErr);
      return;
    }
    if (newPin !== confirmPin) {
      setError('La confirmación no coincide con el PIN nuevo.');
      return;
    }
    if (enabled && !/^\d{4,6}$/.test(currentPin)) {
      setError('Ingresa tu PIN actual para cambiarlo.');
      return;
    }
    setBusy('save');
    try {
      await setPin(newPin, enabled ? currentPin : undefined);
      success(enabled ? 'PIN actualizado.' : 'PIN activado. Se pedirá al abrir la aplicación.');
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el PIN.');
    } finally {
      setBusy(null);
    }
  };

  const handleDisable = async () => {
    setError(null);
    if (!/^\d{4,6}$/.test(currentPin)) {
      setError('Ingresa tu PIN actual para desactivarlo.');
      return;
    }
    setBusy('disable');
    try {
      await disablePin(currentPin);
      success('PIN desactivado. La aplicación se abrirá sin pedir PIN.');
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo desactivar el PIN.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="form-stack">
      <div className="pin-status-row">
        <span className={`pin-status-icon${enabled ? ' is-on' : ''}`} aria-hidden="true">
          {enabled ? <Lock size={20} /> : <LockOpen size={20} />}
        </span>
        <div className="pin-status-text">
          <strong>{enabled ? 'PIN activado' : 'PIN desactivado'}</strong>
          <p>
            {enabled
              ? 'Al abrir la aplicación se pedirá un PIN de 4 a 6 dígitos en este dispositivo.'
              : 'Activa un PIN de 4 a 6 dígitos para que no cualquiera vea la información al abrir la app.'}
          </p>
        </div>
        <span className={`chip ${enabled ? 'chip-paid' : 'chip-neutral'}`}>{enabled ? 'Activo' : 'Inactivo'}</span>
      </div>

      <form className="form-stack" onSubmit={submitPin}>
        {enabled && (
          <div className="field">
            <label htmlFor="pin-current">PIN actual</label>
            <input
              id="pin-current"
              className="input input-pin"
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              autoComplete="off"
              placeholder="••••"
              value={currentPin}
              onChange={(e) => {
                setCurrentPin(digits(e.target.value));
                setError(null);
              }}
            />
          </div>
        )}
        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="pin-new">{enabled ? 'PIN nuevo' : 'PIN (4 a 6 dígitos)'}</label>
            <input
              id="pin-new"
              className="input input-pin"
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              autoComplete="off"
              placeholder="••••"
              value={newPin}
              onChange={(e) => {
                setNewPin(digits(e.target.value));
                setError(null);
              }}
            />
            <p className="field-hint">Solo números, entre 4 y 6 dígitos.</p>
          </div>
          <div className="field">
            <label htmlFor="pin-confirm">Confirmar PIN</label>
            <input
              id="pin-confirm"
              className="input input-pin"
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              autoComplete="off"
              placeholder="••••"
              value={confirmPin}
              onChange={(e) => {
                setConfirmPin(digits(e.target.value));
                setError(null);
              }}
            />
            <p className="field-hint">{newPin.length >= 4 && newPin === confirmPin ? 'Los PIN coinciden.' : 'Repite el PIN nuevo.'}</p>
          </div>
        </div>

        {error && (
          <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
            {error}
          </InlineNote>
        )}

        <div className="btn-row">
          <button type="submit" className="btn btn-primary" disabled={busy !== null}>
            <KeyRound size={16} /> {busy === 'save' ? 'Guardando…' : enabled ? 'Cambiar PIN' : 'Activar PIN'}
          </button>
          {enabled && (
            <button
              type="button"
              className="btn btn-danger-outline"
              onClick={() => void handleDisable()}
              disabled={busy !== null}
            >
              <LockOpen size={16} /> {busy === 'disable' ? 'Desactivando…' : 'Desactivar PIN'}
            </button>
          )}
        </div>
      </form>

      <InlineNote tone="warning" icon={<ShieldCheck size={18} />}>
        El PIN es una protección local sencilla: evita el acceso casual, pero no cifra la base de datos del navegador. Si
        lo olvidas, deberás borrar los datos del sitio para volver a entrar y perderás la información no respaldada. Las
        copias de seguridad no incluyen el PIN.
      </InlineNote>
    </div>
  );
}

/* ---------------------------- Copias de seguridad ---------------------------- */

function BackupSection() {
  const { success, error: toastError } = useToast();
  const confirm = useConfirm();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'export' | 'import' | 'reset' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleExport = async () => {
    setError(null);
    setBusy('export');
    try {
      const json = await exportBackupJson();
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const d = new Date();
      const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      a.href = url;
      a.download = `setpoint-respaldo-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      success('Copia de seguridad descargada.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo exportar la copia de seguridad.');
    } finally {
      setBusy(null);
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        throw new Error('El archivo no contiene un JSON válido.');
      }
      const backup = validateBackup(raw);
      const exported = backup.exportedAt ? new Date(backup.exportedAt) : null;
      const ok = await confirm({
        title: '¿Importar esta copia de seguridad?',
        message: (
          <>
            Se <strong>reemplazarán todos los datos actuales</strong> por los de la copia
            {exported && !Number.isNaN(exported.getTime()) ? ` exportada el ${exported.toLocaleDateString('es-PE')}` : ''}:{' '}
            <strong>{backup.players.length}</strong> jugador{backup.players.length === 1 ? '' : 'es'}, <strong>{backup.sessions.length}</strong>{' '}
            sesi{backup.sessions.length === 1 ? 'ón' : 'ones'} y <strong>{backup.cashMovements.length}</strong> movimiento
            {backup.cashMovements.length === 1 ? '' : 's'} de caja. Tu PIN local se conserva.
          </>
        ),
        confirmLabel: 'Importar y reemplazar',
        tone: 'warning',
      });
      if (!ok) return;
      setBusy('import');
      const result = await importBackup(backup);
      success(
        `Copia importada: ${result.sessions} jornadas, ${result.players} jugadores, ${result.venues} lugares y ${result.movements} movimientos.`
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'No se pudo importar la copia de seguridad.';
      setError(msg);
      toastError(msg);
    } finally {
      setBusy(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleReset = async () => {
    setError(null);
    const ok = await confirm({
      title: '¿Borrar todos los datos de SetPoint?',
      message: (
        <>
          Se eliminarán <strong>todas</strong> las sesiones, jugadores, movimientos de caja y la configuración (incluido el
          PIN). Esta acción no se puede deshacer. Si necesitas conservar algo, exporta primero una copia de seguridad.
        </>
      ),
      confirmLabel: 'Sí, borrar todo',
      tone: 'danger',
    });
    if (!ok) return;
    setBusy('reset');
    try {
      await resetAllData();
      sessionStorage.removeItem('setpoint-unlocked');
      success('Todos los datos fueron borrados. La aplicación quedó como nueva.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron borrar los datos.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="form-stack">
      <div className="backup-grid">
        <div className="backup-card">
          <span className="backup-icon tone-info" aria-hidden="true">
            <Download size={20} />
          </span>
          <div className="backup-text">
            <strong>Exportar copia de seguridad</strong>
            <p>
              Descarga un archivo JSON con todos tus jugadores, sesiones (participantes, equipos, partidos, incidencias) y
              movimientos de caja. No incluye el PIN.
            </p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleExport()} disabled={busy !== null}>
            <Download size={16} /> {busy === 'export' ? 'Exportando…' : 'Exportar .json'}
          </button>
        </div>

        <div className="backup-card">
          <span className="backup-icon tone-warning" aria-hidden="true">
            <Upload size={20} />
          </span>
          <div className="backup-text">
            <strong>Importar copia de seguridad</strong>
            <p>
              Restaura un archivo exportado por SetPoint. Se valida antes de importar y <strong>reemplaza todos los datos
              actuales</strong>; el PIN local se mantiene.
            </p>
          </div>
          <input
            ref={fileInputRef}
            id="backup-file"
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={(e) => void handleFile(e.target.files?.[0])}
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={busy !== null}
          >
            <Upload size={16} /> {busy === 'import' ? 'Importando…' : 'Elegir archivo…'}
          </button>
        </div>
      </div>

      {error && (
        <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
          {error}
        </InlineNote>
      )}

      <div className="danger-zone">
        <div className="danger-zone-text">
          <strong>
            <Trash2 size={16} /> Zona de riesgo
          </strong>
          <p>
            Borra definitivamente todos los datos guardados en este navegador y restaura la configuración inicial. No se
            puede deshacer.
          </p>
        </div>
        <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => void handleReset()} disabled={busy !== null}>
          <RefreshCw size={16} /> {busy === 'reset' ? 'Borrando…' : 'Restablecer todos los datos'}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------- Página ------------------------------- */

export function SettingsPage() {
  const settings = useSettings();
  const sessions = useSessions();
  const players = usePlayers();

  const counts = useMemo(
    () => ({
      sessions: sessions?.length ?? 0,
      players: players?.length ?? 0,
      incidents: (sessions ?? []).reduce((acc, s) => acc + s.incidents.length, 0),
    }),
    [sessions, players]
  );

  if (!settings) return <LoadingBlock label="Cargando configuración…" />;

  return (
    <div className="page settings-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">Sistema</span>
          <h1 className="page-title">Configuración</h1>
          <p className="page-subtitle">
            Valores por defecto para nuevas jornadas, puntuación deportiva, sincronización entre dispositivos, PIN de
            acceso y copias de seguridad. Todo funciona sin internet.
          </p>
        </div>
      </header>

      <div className="settings-layout">
        <section className="card">
          <div className="card-head-row">
            <div>
              <span className="eyebrow">Cancha</span>
              <h2 className="card-title">
                <Wallet size={18} /> Tarifa y duración
              </h2>
              <p className="card-subtitle">Se usan para prellenar el costo y la duración al crear una sesión nueva.</p>
            </div>
          </div>
          <GeneralForm settings={settings} />
        </section>

        <section className="card">
          <div className="card-head-row">
            <div>
              <span className="eyebrow">Ranking</span>
              <h2 className="card-title">
                <Trophy size={18} /> Puntuación deportiva
              </h2>
              <p className="card-subtitle">Puntos que suma cada jugador según el resultado de su partido.</p>
            </div>
          </div>
          <PointsForm settings={settings} />
        </section>

        <Suspense
          fallback={
            <section className="card">
              <LoadingBlock label="Cargando sincronización…" />
            </section>
          }
        >
          <CloudSyncCard />
        </Suspense>

        <section className="card">
          <div className="card-head-row">
            <div>
              <span className="eyebrow">Privacidad local</span>
              <h2 className="card-title">
                <KeyRound size={18} /> PIN de acceso
              </h2>
              <p className="card-subtitle">Bloquea la aplicación al abrirla en este dispositivo.</p>
            </div>
          </div>
          <PinSection settings={settings} />
        </section>

        <section className="card">
          <div className="card-head-row">
            <div>
              <span className="eyebrow">Tus datos</span>
              <h2 className="card-title">
                <DatabaseBackup size={18} /> Copias de seguridad
              </h2>
              <p className="card-subtitle">
                Ahora mismo hay {counts.sessions} sesi{counts.sessions === 1 ? 'ón' : 'ones'}, {counts.players} jugador
                {counts.players === 1 ? '' : 'es'} y {counts.incidents} incidencia{counts.incidents === 1 ? '' : 's'}{' '}
                guardadas.
              </p>
            </div>
          </div>
          <BackupSection />
        </section>
      </div>

      <div className="info-grid">
        <div className="info-card">
          <strong>
            <Clock size={15} /> Dónde se guardan los datos
          </strong>
          <p>
            En la base de datos local del navegador (IndexedDB). No se envía nada a internet. Si borras los datos del
            navegador o cambias de dispositivo, necesitarás una copia de seguridad.
          </p>
        </div>
        <div className="info-card">
          <strong>
            <Wallet size={15} /> Regla de aportes
          </strong>
          <p>
            El aporte automático es techo(costo ÷ responsables) al siguiente S/ 0.10. El sobrante pasa a Caja. Puedes
            revisar el detalle en <Link to="/ayuda" className="text-link">Guía rápida</Link>.
          </p>
        </div>
        <div className="info-card">
          <strong>
            <ShieldCheck size={15} /> Sesiones congeladas
          </strong>
          <p>
            La tarifa, duración y puntuación por defecto solo afectan a sesiones nuevas. Las sesiones existentes mantienen
            sus propios valores.
          </p>
        </div>
      </div>
    </div>
  );
}
