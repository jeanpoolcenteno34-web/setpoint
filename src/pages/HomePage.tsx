import {
  ArrowRight,
  CalendarDays,
  ChartNoAxesColumn,
  ChevronRight,
  History,
  Plus,
  Swords,
  Users,
  Volleyball,
  Wallet,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MatchSummaryRow } from '../components/MatchSummaryRow';
import { NewSessionModal } from '../components/NewSessionModal';
import { formatDayMonth, formatLongDate, formatShortDate, todayStr } from '../domain/dates';
import { summarizeFinance } from '../domain/finance';
import { formatSoles } from '../domain/money';
import { getPlayedSets } from '../domain/stats';
import type { Session } from '../domain/types';
import { LoadingBlock, PlayerAvatar, ProgressBar, SessionStatusBadge } from '../ui/components';
import { activeSessionOf, useCashMovements, useSessions } from '../ui/hooks';
import { buildCashLedger } from '../domain/finance';

function PlayerStack({ session }: { session: Session }) {
  const shown = session.participants.slice(0, 5);
  if (shown.length === 0) return <span className="muted small">Sin participantes aún</span>;
  return (
    <div className="player-stack" aria-label={`${session.participants.length} participantes`}>
      {shown.map((p) => (
        <PlayerAvatar key={p.playerId} name={p.name} size="sm" />
      ))}
      {session.participants.length > shown.length && (
        <span className="avatar avatar-sm avatar-more">+{session.participants.length - shown.length}</span>
      )}
    </div>
  );
}

function CurrentSessionCard({ session, isActive }: { session: Session; isActive: boolean }) {
  const fin = summarizeFinance(session);
  const today = todayStr();
  const title = isActive ? 'Sesión actual' : session.date === today ? 'Sesión de hoy' : 'Última sesión';
  const paidPct = fin.expectedTotalCents > 0 ? (fin.collectedCents / fin.expectedTotalCents) * 100 : fin.costCents === 0 ? 100 : 0;
  const results = [...session.matches]
    .filter((m) => getPlayedSets(m).length > 0)
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
    .slice(0, 3);
  const nextMatch = [...session.matches].filter((m) => getPlayedSets(m).length === 0)[0];

  return (
    <section className="card home-session-card">
      <div className="home-card-head">
        <div>
          <span className="eyebrow">{title}</span>
          <h2 className="home-session-date">{formatLongDate(session.date)}</h2>
        </div>
        <SessionStatusBadge status={session.status} />
      </div>

      <div className="home-session-people">
        <PlayerStack session={session} />
        <span className="muted small">
          {session.participants.length === 0
            ? 'Agrega a quienes jugarán hoy'
            : `${session.participants.length} participantes · ${fin.responsibleCount} pagan cancha`}
        </span>
      </div>

      <div className="tile-grid tile-grid-4">
        <div className="stat-tile">
          <span className="stat-label">Jugadores</span>
          <strong className="stat-value">{session.participants.length}</strong>
        </div>
        <div className="stat-tile">
          <span className="stat-label">Cancha</span>
          <strong className="stat-value">{formatSoles(session.courtCostCents)}</strong>
        </div>
        <div className="stat-tile">
          <span className="stat-label">Aporte</span>
          <strong className="stat-value">
            {fin.responsibleCount > 0 ? formatSoles(fin.autoDueCents) : '—'}
          </strong>
        </div>
        <div className="stat-tile">
          <span className="stat-label">Partidos</span>
          <strong className="stat-value">{session.matches.length}</strong>
        </div>
      </div>

      <div className="home-pay-block">
        <div className="home-pay-top">
          <div>
            <span className="eyebrow">Estado de pagos</span>
            <p className="home-pay-count">
              {fin.payableCount === 0 ? (
                'Sin aportes por cobrar'
              ) : (
                <>
                  <strong>{fin.fullyPaidCount}</strong> de <strong>{fin.payableCount}</strong> pagados
                  {fin.partialCount > 0 && <span className="muted"> · {fin.partialCount} parcial</span>}
                </>
              )}
            </p>
          </div>
          <div className="home-pay-amount">
            <span className="eyebrow">Recaudado</span>
            <strong>{formatSoles(fin.collectedCents)}</strong>
          </div>
        </div>
        <ProgressBar
          value={paidPct}
          tone={fin.surplusCents >= 0 && fin.dueSatisfied ? 'success' : 'primary'}
        />
        <div className="home-pay-foot">
          {fin.surplusCents > 0 ? (
            <span className="money-good">Sobrante para caja: +{formatSoles(fin.surplusCents)}</span>
          ) : fin.surplusCents < 0 ? (
            <span className="money-bad">Faltante por cubrir: {formatSoles(fin.faltanteCents)}</span>
          ) : (
            <span className="money-neutral">Cancha cubierta al 100%</span>
          )}
          {fin.pendingCents > 0 && (
            <span className="muted small">Pendiente de cobro: {formatSoles(fin.pendingCents)}</span>
          )}
        </div>
      </div>

      <div className="home-results">
        <div className="section-row">
          <h3 className="section-title">Últimos resultados</h3>
          {session.matches.length > 0 && (
            <Link to={`/sesion/${session.id}/partidos`} className="text-link">
              Ver todos <ChevronRight size={15} />
            </Link>
          )}
        </div>
        {results.length === 0 ? (
          <div className="mini-empty">
            <span className="mini-empty-icon">
              <Swords size={18} />
            </span>
            <div>
              <strong>Aún no hay resultados</strong>
              <p>
                {session.teams.length < 2
                  ? 'Crea al menos dos equipos para empezar a jugar.'
                  : 'Crea un partido y registra el marcador de cada set.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="match-list">
            {results.map((m) => (
              <MatchSummaryRow key={m.id} session={session} match={m} />
            ))}
          </div>
        )}
        {nextMatch && results.length > 0 && (
          <p className="muted small home-next">
            Próximo: {nextMatch.name} · {formatShortDate(session.date)}
          </p>
        )}
      </div>

      <div className="home-session-actions">
        <Link to={`/sesion/${session.id}`} className="btn btn-primary btn-block">
          {isActive ? 'Continuar sesión' : 'Abrir sesión'} <ArrowRight size={18} />
        </Link>
        <Link to={`/sesion/${session.id}/partidos`} className="btn btn-secondary btn-block">
          <Swords size={17} /> Partidos
        </Link>
      </div>
    </section>
  );
}

export function HomePage() {
  const sessions = useSessions();
  const movements = useCashMovements();
  const [newOpen, setNewOpen] = useState(false);

  const ledger = useMemo(() => (movements ? buildCashLedger(movements) : null), [movements]);

  if (!sessions || !movements || !ledger) {
    return <LoadingBlock />;
  }

  const today = todayStr();
  const active = activeSessionOf(sessions);
  const current = active ?? sessions.find((s) => s.date === today) ?? sessions[0] ?? null;
  const isActive = Boolean(active && current && active.id === current.id);
  const heroFin = active ? summarizeFinance(active) : null;
  const otherSessions = sessions.filter((s) => s.id !== current?.id).slice(0, 3);

  return (
    <div className="page home-page">
      <section className={`hero hero-home${active ? ' has-session' : ''}`}>
        <div className="hero-deco" aria-hidden="true">
          <Volleyball size={190} strokeWidth={1.1} />
        </div>
        <div className="hero-content">
          <span className="hero-kicker">
            <span className="hero-kicker-dot" />
            {active ? 'Sesión en curso' : 'Tu jornada de vóley'}
          </span>
          {active && heroFin ? (
            <>
              <h1 className="hero-title">{formatLongDate(active.date)}</h1>
              <p className="hero-text">
                {active.participants.length === 0
                  ? 'Empieza agregando a los participantes de hoy.'
                  : `${active.participants.length} participantes · ${active.matches.length} ${
                      active.matches.length === 1 ? 'partido registrado' : 'partidos registrados'
                    }`}
              </p>
              <div className="hero-stats">
                <div>
                  <span>Recaudado</span>
                  <strong>{formatSoles(heroFin.collectedCents)}</strong>
                </div>
                <div>
                  <span>Aporte</span>
                  <strong>{heroFin.responsibleCount > 0 ? formatSoles(heroFin.autoDueCents) : '—'}</strong>
                </div>
                <div>
                  <span>Pagaron</span>
                  <strong>
                    {heroFin.fullyPaidCount}/{heroFin.payableCount}
                  </strong>
                </div>
              </div>
              <div className="hero-actions">
                <Link to={`/sesion/${active.id}`} className="btn btn-lime btn-lg">
                  Continuar sesión <ArrowRight size={19} />
                </Link>
                <button type="button" className="btn btn-ghost-light btn-lg" onClick={() => setNewOpen(true)}>
                  <Plus size={19} /> Nueva sesión
                </button>
              </div>
            </>
          ) : (
            <>
              <h1 className="hero-title">Organiza tu próxima jornada</h1>
              <p className="hero-text">
                Sesiones por día, aportes exactos, equipos, partidos, caja y estadísticas. Todo en un solo lugar, pensado
                para usar desde el celular.
              </p>
              <div className="hero-actions">
                <button type="button" className="btn btn-lime btn-lg" onClick={() => setNewOpen(true)}>
                  <Plus size={20} /> NUEVA SESIÓN
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      <div className="home-grid">
        <div className="home-col-main">
          {current ? (
            <CurrentSessionCard session={current} isActive={isActive} />
          ) : (
            <section className="card">
              <div className="home-card-head">
                <div>
                  <span className="eyebrow">Primeros pasos</span>
                  <h2 className="home-session-date">Tu primera sesión en 3 pasos</h2>
                </div>
              </div>
              <ol className="steps-list">
                <li>
                  <span className="step-num">1</span>
                  <div>
                    <strong>Crea la sesión de hoy</strong>
                    <p>Elige la fecha, la duración y el costo de la cancha.</p>
                  </div>
                </li>
                <li>
                  <span className="step-num">2</span>
                  <div>
                    <strong>Agrega participantes</strong>
                    <p>Marca quiénes comparten el costo de la cancha y registra sus pagos.</p>
                  </div>
                </li>
                <li>
                  <span className="step-num">3</span>
                  <div>
                    <strong>Equipos, partidos y sets</strong>
                    <p>Genera equipos, registra resultados, cambios y consulta las estadísticas.</p>
                  </div>
                </li>
              </ol>
              <button type="button" className="btn btn-primary btn-lg btn-block" onClick={() => setNewOpen(true)}>
                <Plus size={19} /> {active ? 'Nueva sesión' : 'NUEVA SESIÓN'}
              </button>
            </section>
          )}

          {current && (
            <div className="home-quick-links">
              <Link to={`/sesion/${current.id}/aportes`} className="quick-link">
                <span className="quick-link-icon tone-money">
                  <Wallet size={19} />
                </span>
                <span>
                  <strong>Aportes</strong>
                  <small>Cobros y responsables</small>
                </span>
                <ChevronRight size={17} />
              </Link>
              <Link to={`/sesion/${current.id}/equipos`} className="quick-link">
                <span className="quick-link-icon tone-team">
                  <Users size={19} />
                </span>
                <span>
                  <strong>Equipos</strong>
                  <small>Arma o genera equipos</small>
                </span>
                <ChevronRight size={17} />
              </Link>
              <Link to={`/estadisticas`} className="quick-link">
                <span className="quick-link-icon tone-result">
                  <ChartNoAxesColumn size={19} />
                </span>
                <span>
                  <strong>Estadísticas</strong>
                  <small>Rankings y rendimiento</small>
                </span>
                <ChevronRight size={17} />
              </Link>
              <Link to="/calendario" className="quick-link">
                <span className="quick-link-icon tone-neutral">
                  <CalendarDays size={19} />
                </span>
                <span>
                  <strong>Calendario</strong>
                  <small>Consulta y crea sesiones</small>
                </span>
                <ChevronRight size={17} />
              </Link>
            </div>
          )}
        </div>

        <aside className="home-col-side">
          <section className="card cash-mini-card">
            <div className="cash-mini-head">
              <span className="section-title">Caja</span>
              <Link to="/caja" className="text-link">
                Ver caja <ChevronRight size={15} />
              </Link>
            </div>
            <div className="cash-mini-balance">
              <span className="eyebrow">Saldo actual</span>
              <strong className={ledger.balanceCents < 0 ? 'is-negative' : ''}>{formatSoles(ledger.balanceCents)}</strong>
            </div>
            <div className="cash-mini-stats">
              <div>
                <span className="eyebrow">Ingresos</span>
                <span className="money-good">{formatSoles(ledger.incomeCents)}</span>
              </div>
              <div>
                <span className="eyebrow">Gastos</span>
                <span className="money-bad">{formatSoles(ledger.expenseCents)}</span>
              </div>
            </div>
            <p className="cash-mini-note">
              El sobrante de cada jornada se guarda aquí automáticamente. No se mezcla con los resultados deportivos.
            </p>
          </section>

          {otherSessions.length > 0 && (
            <section className="card recent-card">
              <div className="cash-mini-head">
                <span className="section-title">Sesiones recientes</span>
                <Link to="/historial" className="text-link">
                  Historial <ChevronRight size={15} />
                </Link>
              </div>
              <div className="recent-list">
                {otherSessions.map((s) => {
                  const f = summarizeFinance(s);
                  return (
                    <Link key={s.id} to={`/sesion/${s.id}`} className="recent-item">
                      <span className="recent-date">
                        <strong>{formatDayMonth(s.date).split(' ')[0]}</strong>
                        <small>{formatDayMonth(s.date).split(' ')[1]}</small>
                      </span>
                      <span className="recent-info">
                        <strong>{formatLongDate(s.date).replace(/^\w+ /, '')}</strong>
                        <small>
                          {s.participants.length} part. · {s.matches.length} {s.matches.length === 1 ? 'partido' : 'partidos'} ·{' '}
                          {f.surplusCents > 0 ? `sobrante ${formatSoles(f.surplusCents)}` : 'sin sobrante'}
                        </small>
                      </span>
                      <ChevronRight size={17} className="recent-chevron" />
                    </Link>
                  );
                })}
              </div>
              <Link to="/historial" className="btn btn-secondary btn-block btn-sm">
                <History size={16} /> Ver todo el historial
              </Link>
            </section>
          )}
        </aside>
      </div>

      <NewSessionModal open={newOpen} onClose={() => setNewOpen(false)} />
    </div>
  );
}
