import { ArrowLeft, CircleCheck, Pencil, RotateCcw, Trash2, Volleyball } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { EditSessionModal } from '../components/EditSessionModal';
import { formatLongDate, formatTime, minutesToHoursLabel } from '../domain/dates';
import { summarizeFinance } from '../domain/finance';
import { formatSoles } from '../domain/money';
import type { Session } from '../domain/types';
import { deleteSession, finishSession, reopenSession } from '../services/sessionService';
import { EmptyState, LoadingBlock, SessionStatusBadge } from '../ui/components';
import { useConfirm, useToast } from '../ui/feedback';
import { useSession } from '../ui/hooks';

export interface SessionOutletContext {
  session: Session;
}

export function useSessionCtx(): SessionOutletContext {
  return useOutletContext<SessionOutletContext>();
}

const TABS = [
  { to: '', label: 'Resumen', end: true },
  { to: 'aportes', label: 'Aportes' },
  { to: 'equipos', label: 'Equipos' },
  { to: 'partidos', label: 'Partidos' },
  { to: 'incidencias', label: 'Incidencias' },
  { to: 'informe', label: 'Informe' },
];

export function SessionLayout() {
  const { id } = useParams<{ id: string }>();
  const session = useSession(id);
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { success, error: toastError } = useToast();
  const [editOpen, setEditOpen] = useState(false);

  if (session === undefined) return <LoadingBlock label="Cargando sesión…" />;

  if (session === null) {
    return (
      <div className="page">
        <EmptyState
          icon={<Volleyball size={28} />}
          title="Sesión no encontrada"
          text="Es posible que esta sesión haya sido eliminada o que el enlace ya no sea válido."
        >
          <Link to="/historial" className="btn btn-primary">
            Ver historial de sesiones
          </Link>
        </EmptyState>
      </div>
    );
  }

  const fin = summarizeFinance(session);
  const isActive = session.status === 'active';

  const handleFinish = async () => {
    const ok = await confirm({
      title: '¿Finalizar la sesión?',
      message: (
        <>
          La sesión del <strong>{formatLongDate(session.date)}</strong> pasará a estado finalizada. Podrás seguir
          editándola o reabrirla cuando quieras; el sobrante en Caja se mantiene actualizado.
        </>
      ),
      confirmLabel: 'Finalizar sesión',
      tone: 'primary',
    });
    if (!ok) return;
    try {
      await finishSession(session.id);
      success('Sesión finalizada.');
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'No se pudo finalizar la sesión.');
    }
  };

  const handleReopen = async () => {
    const ok = await confirm({
      title: '¿Reabrir esta sesión?',
      message: 'Si hay otra sesión en curso, se finalizará automáticamente. Solo puede haber una sesión activa a la vez.',
      confirmLabel: 'Reabrir sesión',
      tone: 'primary',
    });
    if (!ok) return;
    try {
      await reopenSession(session.id);
      success('Sesión reabierta.');
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'No se pudo reabrir la sesión.');
    }
  };

  const handleDelete = async () => {
    const ok = await confirm({
      title: '¿Eliminar la sesión?',
      message: (
        <>
          Se eliminará la sesión del <strong>{formatLongDate(session.date)}</strong> con sus participantes, equipos,
          partidos, incidencias y su sobrante automático en Caja. Los movimientos manuales de caja se conservan. Esta
          acción no se puede deshacer.
        </>
      ),
      confirmLabel: 'Eliminar sesión',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteSession(session.id);
      success('Sesión eliminada.');
      navigate('/historial');
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'No se pudo eliminar la sesión.');
    }
  };

  return (
    <div className="page session-page">
      <section className="session-hero">
        <div className="session-hero-top">
          <Link to="/historial" className="back-link">
            <ArrowLeft size={16} /> Historial
          </Link>
          <SessionStatusBadge status={session.status} />
        </div>
        <div className="session-hero-main">
          <div className="session-hero-text">
            <span className="eyebrow on-dark">Sesión</span>
            <h1 className="session-hero-title">{formatLongDate(session.date)}</h1>
            <p className="session-hero-meta">
              {minutesToHoursLabel(session.durationMinutes)} · Cancha {formatSoles(session.courtCostCents)}
              {session.finishedAt && !isActive ? ` · Finalizada ${formatTime(session.finishedAt)}` : ''}
            </p>
          </div>
        </div>
        <div className="session-hero-stats">
          <div>
            <span>Participantes</span>
            <strong>{session.participants.length}</strong>
          </div>
          <div>
            <span>Recaudado</span>
            <strong>{formatSoles(fin.collectedCents)}</strong>
          </div>
          <div>
            <span>{fin.surplusCents >= 0 ? 'Sobrante' : 'Faltante'}</span>
            <strong className={fin.surplusCents < 0 ? 'is-bad' : fin.surplusCents > 0 ? 'is-good' : ''}>
              {formatSoles(Math.abs(fin.surplusCents))}
            </strong>
          </div>
          <div>
            <span>Partidos</span>
            <strong>{session.matches.length}</strong>
          </div>
        </div>
        <div className="session-hero-actions">
          {isActive ? (
            <button type="button" className="btn btn-lime btn-sm" onClick={handleFinish}>
              <CircleCheck size={17} /> Finalizar sesión
            </button>
          ) : (
            <button type="button" className="btn btn-lime btn-sm" onClick={handleReopen}>
              <RotateCcw size={17} /> Reabrir sesión
            </button>
          )}
          <button type="button" className="btn btn-ghost-light btn-sm" onClick={() => setEditOpen(true)}>
            <Pencil size={16} /> Editar datos
          </button>
          <button
            type="button"
            className="btn btn-ghost-light btn-sm btn-icon-text danger-ghost"
            onClick={handleDelete}
            aria-label="Eliminar sesión"
          >
            <Trash2 size={16} /> Eliminar
          </button>
        </div>
      </section>

      <nav className="session-tabs" aria-label="Secciones de la sesión">
        {TABS.map((t) => (
          <NavLink
            key={t.label}
            to={t.to === '' ? `/sesion/${session.id}` : `/sesion/${session.id}/${t.to}`}
            end={t.end}
            className={({ isActive: tabActive }) => `session-tab${tabActive ? ' is-active' : ''}`}
          >
            {t.label}
            {t.label === 'Incidencias' && session.incidents.length > 0 && (
              <span className="tab-count">{session.incidents.length}</span>
            )}
          </NavLink>
        ))}
      </nav>

      <Outlet context={{ session } satisfies SessionOutletContext} />

      <EditSessionModal open={editOpen} onClose={() => setEditOpen(false)} session={session} />
    </div>
  );
}
