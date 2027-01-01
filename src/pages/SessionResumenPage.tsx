import {
  ArrowRight,
  Check,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  Clock,
  FileText,
  MapPin,
  Plus,
  Swords,
  TriangleAlert,
  UserCheck,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ATTENDANCE_META, ATTENDANCE_ORDER, attendanceOf } from '../domain/attendance';
import { minutesToHoursLabel } from '../domain/dates';
import { isFreeRental, summarizeFinance } from '../domain/finance';
import { formatSoles } from '../domain/money';
import { getPlayedSets } from '../domain/stats';
import { IncidentItem } from '../ui/incidents';
import { InlineNote, ProgressBar } from '../ui/components';
import { useSessionCtx } from './SessionLayout';

export function SessionResumenPage() {
  const { session } = useSessionCtx();
  const fin = useMemo(() => summarizeFinance(session), [session]);
  const freeRental = isFreeRental(session);

  const attendanceCounts = useMemo(() => {
    const counts = Object.fromEntries(ATTENDANCE_ORDER.map((s) => [s, 0])) as Record<string, number>;
    for (const p of session.participants) counts[attendanceOf(p)] += 1;
    return counts;
  }, [session.participants]);

  const playedMatches = session.matches.filter((m) => getPlayedSets(m).length > 0).length;
  const playedSets = session.matches.reduce((acc, m) => acc + getPlayedSets(m).length, 0);
  const paidPct = fin.expectedTotalCents > 0 ? (fin.collectedCents / fin.expectedTotalCents) * 100 : 0;

  const steps = [
    {
      label: 'Agrega participantes',
      hint: 'Quienes jugarán hoy; puedes crear jugadores nuevos sin salir de la sesión.',
      done: session.participants.length > 0,
      to: `/sesion/${session.id}/aportes`,
      cta: 'Ir a Aportes',
    },
    {
      label: 'Confirma quién paga la cancha',
      hint: 'Marca responsables y registra pagos. El aporte se calcula al décimo hacia arriba.',
      done: session.participants.length > 0 && fin.responsibleCount > 0,
      to: `/sesion/${session.id}/aportes`,
      cta: 'Revisar aportes',
    },
    {
      label: 'Arma al menos dos equipos',
      hint: 'Créalos manualmente o genera un reparto aleatorio y ajústalo a tu gusto.',
      done: session.teams.length >= 2,
      to: `/sesion/${session.id}/equipos`,
      cta: 'Ir a Equipos',
    },
    {
      label: 'Crea un partido',
      hint: 'Elige los equipos y la cantidad de sets; el marcador numérico es opcional.',
      done: session.matches.length > 0,
      to: `/sesion/${session.id}/partidos`,
      cta: 'Ir a Partidos',
    },
    {
      label: 'Registra sets y cambios',
      hint: 'Marca el equipo ganador de cada set y registra sustituciones con su impacto en el alquiler.',
      done: playedSets > 0,
      to: `/sesion/${session.id}/partidos`,
      cta: 'Ver partidos',
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const allDone = doneCount === steps.length;
  const recentIncidents = [...session.incidents].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 5);

  return (
    <div className="session-tab-panel">
      <section className="card jornada-card">
        <div className="jornada-head">
          <div>
            <span className="eyebrow">
              <Zap size={13} /> Modo jornada
            </span>
            <h2 className="card-title">Acciones rápidas</h2>
          </div>
          <div className="jornada-context">
            {session.venueName && (
              <span className="jornada-chip">
                <MapPin size={13} /> {session.venueName}
              </span>
            )}
            {(session.startTime || session.endTime) && (
              <span className="jornada-chip">
                <Clock size={13} /> {[session.startTime, session.endTime].filter(Boolean).join(' – ')}
              </span>
            )}
            {freeRental && <span className="jornada-chip is-free">Cancha gratuita</span>}
          </div>
        </div>
        <div className="jornada-actions">
          <Link to={`/sesion/${session.id}/aportes`} className="jornada-action">
            <UserCheck size={19} />
            <span>Asistencia y pagos</span>
          </Link>
          <Link to={`/sesion/${session.id}/aportes`} className="jornada-action">
            <Users size={19} />
            <span>Agregar jugador</span>
          </Link>
          <Link to={`/sesion/${session.id}/equipos`} className="jornada-action">
            <Swords size={19} />
            <span>Crear equipos</span>
          </Link>
          <Link to={`/sesion/${session.id}/partidos`} className="jornada-action">
            <Check size={19} />
            <span>Set ganado</span>
          </Link>
          <Link to={`/sesion/${session.id}/incidencias`} className="jornada-action">
            <ClipboardList size={19} />
            <span>Incidencia</span>
          </Link>
          <Link to={`/sesion/${session.id}/informe`} className="jornada-action">
            <FileText size={19} />
            <span>Informe</span>
          </Link>
        </div>
        {session.participants.length > 0 && (
          <div className="attendance-summary">
            {ATTENDANCE_ORDER.map((st) =>
              attendanceCounts[st] > 0 ? (
                <span key={st} className={`attendance-pill tone-${ATTENDANCE_META[st].tone}`}>
                  {ATTENDANCE_META[st].label}: {attendanceCounts[st]}
                </span>
              ) : null
            )}
          </div>
        )}
      </section>

      <div className="dash-grid">
        <section className="card money-card">
          <div className="card-head-row">
            <div>
              <span className="eyebrow">Dinero de la jornada</span>
              <h2 className="card-title">Aportes y cancha</h2>
            </div>
            <Link to={`/sesion/${session.id}/aportes`} className="btn btn-primary btn-sm">
              <Wallet size={16} /> Gestionar aportes
            </Link>
          </div>

          {freeRental && (
            <InlineNote tone="success">
              Cancha gratuita: no hay aportes obligatorios ni sobrante automático. El dinero voluntario se registra en
              Caja como ingreso manual.
            </InlineNote>
          )}

          <div className="money-hero-row">
            <div>
              <span className="money-hero-label">Recaudado</span>
              <strong className="money-hero-value">{formatSoles(fin.collectedCents)}</strong>
              <span className="muted small">
                {freeRental ? 'jornada sin costo de alquiler' : `de ${formatSoles(session.courtCostCents)} de cancha`}
              </span>
            </div>
            <div className="money-hero-side">
              <span className="money-hero-label">Aporte automático</span>
              <strong>
                {fin.responsibleCount > 0 ? formatSoles(fin.autoDueCents) : '—'}
                <small> c/u</small>
              </strong>
              <span className="muted small">
                {fin.responsibleCount} responsable{fin.responsibleCount === 1 ? '' : 's'}
                {fin.nonResponsibleCount > 0 ? ` · ${fin.nonResponsibleCount} no paga${fin.nonResponsibleCount === 1 ? '' : 'n'}` : ''}
              </span>
            </div>
          </div>

          <ProgressBar value={paidPct} tone={fin.collectedCents >= session.courtCostCents ? 'success' : 'primary'} />

          <div className="money-mini-grid">
            <div>
              <span className="eyebrow">Esperado</span>
              <strong>{formatSoles(fin.expectedTotalCents)}</strong>
            </div>
            <div>
              <span className="eyebrow">Pagados</span>
              <strong>
                {fin.fullyPaidCount}/{fin.payableCount}
              </strong>
            </div>
            <div>
              <span className="eyebrow">Pendiente</span>
              <strong className={fin.pendingCents > 0 ? 'money-bad' : ''}>{formatSoles(fin.pendingCents)}</strong>
            </div>
            <div>
              <span className="eyebrow">{fin.surplusCents >= 0 ? 'Sobrante → Caja' : 'Faltante'}</span>
              <strong className={fin.surplusCents > 0 ? 'money-good' : fin.surplusCents < 0 ? 'money-bad' : ''}>
                {formatSoles(Math.abs(fin.surplusCents))}
              </strong>
            </div>
          </div>

          {fin.hasOverrides && (
            <p className="card-footnote">
              <CircleDollarSign size={15} /> Hay aportes manuales aplicados solo a esta sesión.
            </p>
          )}
        </section>

        <section className="card checklist-card">
          <div className="card-head-row">
            <div>
              <span className="eyebrow">Organización</span>
              <h2 className="card-title">Pasos de la sesión</h2>
            </div>
            <span className={`step-counter${allDone ? ' is-done' : ''}`}>
              {doneCount}/{steps.length}
            </span>
          </div>
          <ol className="checklist">
            {steps.map((step) => (
              <li key={step.label} className={`checklist-item${step.done ? ' is-done' : ''}`}>
                <span className="checklist-mark" aria-hidden="true">
                  {step.done ? <Check size={15} /> : <span />}
                </span>
                <div className="checklist-text">
                  <strong>{step.label}</strong>
                  <p>{step.hint}</p>
                </div>
                {!step.done && (
                  <Link to={step.to} className="btn btn-secondary btn-xs">
                    <Plus size={14} /> {step.cta}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </section>
      </div>

      <div className="quick-grid">
        <Link to={`/sesion/${session.id}/partidos`} className="quick-card">
          <span className="quick-icon tone-result">
            <Swords size={20} />
          </span>
          <span className="quick-text">
            <strong>{session.matches.length} partidos</strong>
            <small>{playedMatches} con resultado · {playedSets} sets registrados</small>
          </span>
          <ChevronRight size={18} />
        </Link>
        <Link to={`/sesion/${session.id}/equipos`} className="quick-card">
          <span className="quick-icon tone-team">
            <Users size={20} />
          </span>
          <span className="quick-text">
            <strong>{session.teams.length} equipos</strong>
            <small>{session.teams.map((t) => t.name).join(', ') || 'Aún sin equipos'}</small>
          </span>
          <ChevronRight size={18} />
        </Link>
        <Link to={`/sesion/${session.id}/incidencias`} className="quick-card">
          <span className="quick-icon tone-warning">
            <TriangleAlert size={20} />
          </span>
          <span className="quick-text">
            <strong>{session.incidents.length} incidencias</strong>
            <small>Historial completo de cambios y observaciones</small>
          </span>
          <ChevronRight size={18} />
        </Link>
        <Link to={`/sesion/${session.id}/informe`} className="quick-card">
          <span className="quick-icon tone-neutral">
            <FileText size={20} />
          </span>
          <span className="quick-text">
            <strong>Informe diario</strong>
            <small>Listo para copiar, imprimir o guardar en PDF</small>
          </span>
          <ChevronRight size={18} />
        </Link>
      </div>

      <div className="dash-grid">
        <section className="card">
          <div className="card-head-row">
            <div>
              <span className="eyebrow">Actividad</span>
              <h2 className="card-title">Últimas incidencias</h2>
            </div>
            <Link to={`/sesion/${session.id}/incidencias`} className="text-link">
              Ver todas <ChevronRight size={15} />
            </Link>
          </div>
          {recentIncidents.length === 0 ? (
            <div className="mini-empty">
              <span className="mini-empty-icon">
                <ClipboardList size={18} />
              </span>
              <div>
                <strong>Sin movimientos todavía</strong>
                <p>Los cambios que hagas en la sesión quedarán registrados aquí.</p>
              </div>
            </div>
          ) : (
            <div className="incident-list is-compact">
              {recentIncidents.map((inc) => (
                <IncidentItem key={inc.id} incident={inc} />
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-head-row">
            <div>
              <span className="eyebrow">Reglas de la sesión</span>
              <h2 className="card-title">Configuración aplicada</h2>
            </div>
          </div>
          <dl className="rule-list">
            {session.venueName && (
              <div>
                <dt>Lugar</dt>
                <dd>{session.venueName}</dd>
              </div>
            )}
            {(session.startTime || session.endTime) && (
              <div>
                <dt>Horario</dt>
                <dd>{[session.startTime, session.endTime].filter(Boolean).join(' – ')}</dd>
              </div>
            )}
            <div>
              <dt>Duración</dt>
              <dd>{minutesToHoursLabel(session.durationMinutes)}</dd>
            </div>
            <div>
              <dt>Costo de cancha</dt>
              <dd>{freeRental ? 'Gratuita (S/ 0.00)' : formatSoles(session.courtCostCents)}</dd>
            </div>
            {!freeRental && (
              <div>
                <dt>Aporte automático</dt>
                <dd>
                  Techo(costo ÷ responsables) al siguiente S/ 0.10 ·{' '}
                  {fin.responsibleCount > 0 ? `${formatSoles(fin.autoDueCents)} c/u` : 'sin responsables aún'}
                </dd>
              </div>
            )}
            {!freeRental && (
              <div>
                <dt>Sobrante</dt>
                <dd>Se envía a Caja automáticamente y se actualiza sin duplicarse.</dd>
              </div>
            )}
            <div>
              <dt>Puntuación deportiva</dt>
              <dd>
                Victoria {session.pointsWin} · Empate {session.pointsDraw} · Derrota {session.pointsLoss} pts (congelada
                al crear la sesión)
              </dd>
            </div>
          </dl>
          {session.notes && (
            <div className="session-notes">
              <span className="eyebrow">Observaciones</span>
              <p>{session.notes}</p>
            </div>
          )}
          <Link to={`/sesion/${session.id}/aportes`} className="text-link">
            Editar costo o duración <ArrowRight size={15} />
          </Link>
        </section>
      </div>
    </div>
  );
}
