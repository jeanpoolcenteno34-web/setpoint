import { CalendarDays, ChevronRight, Clock, MapPin, Plus, Search, Swords, Users, Wallet, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { NewSessionModal } from '../components/NewSessionModal';
import { formatLongDate, minutesToHoursLabel, relativeDayLabel } from '../domain/dates';
import { isFreeRental, summarizeFinance } from '../domain/finance';
import { formatSoles } from '../domain/money';
import { computeSessionStats, getPlayedSets } from '../domain/stats';
import type { Session } from '../domain/types';
import { EmptyState, LoadingBlock, PillToggle, SessionStatusBadge } from '../ui/components';
import { usePlayers, useSessions, useVenues } from '../ui/hooks';

type StatusFilter = 'all' | 'active' | 'finished';
type KindFilter = 'all' | 'paid' | 'free';
type ResultFilter = 'all' | 'W' | 'D' | 'L';

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function SessionCard({ session, index }: { session: Session; index: number }) {
  const fin = summarizeFinance(session);
  const free = isFreeRental(session);
  const playedMatches = session.matches.filter((m) => getPlayedSets(m).length > 0).length;
  const paidPct = fin.expectedTotalCents > 0 ? Math.round((fin.collectedCents / fin.expectedTotalCents) * 100) : 0;
  const schedule = [session.startTime, session.endTime].filter(Boolean).join(' – ');

  return (
    <Link to={`/sesion/${session.id}`} className="history-card">
      <div className="history-card-main">
        <div className="history-card-top">
          <span className="history-index">#{index + 1}</span>
          <SessionStatusBadge status={session.status} />
          {free && <span className="chip chip-paid">Gratuita</span>}
          <span className="history-rel">{relativeDayLabel(session.date)}</span>
        </div>
        <h3 className="history-date">{formatLongDate(session.date)}</h3>
        <div className="history-meta-row">
          {session.venueName && (
            <span>
              <MapPin size={14} /> {session.venueName}
            </span>
          )}
          {schedule && (
            <span>
              <Clock size={14} /> {schedule}
            </span>
          )}
          <span>
            <Clock size={14} /> {minutesToHoursLabel(session.durationMinutes)}
          </span>
          <span>
            <Users size={14} /> {session.participants.length} part.
          </span>
          <span>
            <Swords size={14} /> {session.matches.length} {session.matches.length === 1 ? 'partido' : 'partidos'} ({playedMatches}
            )
          </span>
        </div>
        <div className="history-money-row">
          <span className="history-money-item">
            <small>Cancha</small>
            <strong>{free ? 'Gratis' : formatSoles(session.courtCostCents)}</strong>
          </span>
          <span className="history-money-item">
            <small>Recaudado</small>
            <strong className={fin.collectedCents >= session.courtCostCents ? 'money-good' : ''}>
              {formatSoles(fin.collectedCents)}
            </strong>
          </span>
          <span className="history-money-item">
            <small>{fin.surplusCents >= 0 ? 'Sobrante' : 'Faltante'}</small>
            <strong className={fin.surplusCents > 0 ? 'money-good' : fin.surplusCents < 0 ? 'money-bad' : 'money-neutral'}>
              {formatSoles(Math.abs(fin.surplusCents))}
            </strong>
          </span>
          <span className="history-money-item">
            <small>Pagos</small>
            <strong>
              {fin.fullyPaidCount}/{fin.payableCount}
              {fin.payableCount > 0 && <small className="history-pct"> · {paidPct}%</small>}
            </strong>
          </span>
        </div>
      </div>
      <span className="history-chevron" aria-hidden="true">
        <ChevronRight size={20} />
      </span>
    </Link>
  );
}

/** Resultado de un jugador dentro de una sesión (agrega sus partidos de la jornada). */
function playerSessionResult(session: Session, playerId: string): 'W' | 'D' | 'L' | null {
  const stats = computeSessionStats(session).get(playerId);
  if (!stats || stats.matchesPlayed === 0) return null;
  if (stats.wins > 0 && stats.losses === 0) return 'W';
  if (stats.losses > 0 && stats.wins === 0) return 'L';
  return 'D';
}

export function HistoryPage() {
  const sessions = useSessions();
  const players = usePlayers();
  const venues = useVenues(true);
  const [searchParams, setSearchParams] = useSearchParams();

  const [filter, setFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [venueId, setVenueId] = useState(searchParams.get('venue') ?? '');
  const [playerId, setPlayerId] = useState('');
  const [kind, setKind] = useState<KindFilter>('all');
  const [result, setResult] = useState<ResultFilter>('all');

  const counts = useMemo(() => {
    const list = sessions ?? [];
    return {
      all: list.length,
      active: list.filter((s) => s.status === 'active').length,
      finished: list.filter((s) => s.status === 'finished').length,
    };
  }, [sessions]);

  if (!sessions || !players || !venues) return <LoadingBlock label="Cargando historial…" />;

  const q = normalize(search.trim());
  const hasAdvancedFilters =
    Boolean(dateFrom || dateTo || venueId || playerId || kind !== 'all' || result !== 'all');

  const clearFilters = () => {
    setDateFrom('');
    setDateTo('');
    setVenueId('');
    setPlayerId('');
    setKind('all');
    setResult('all');
    setSearchParams({});
  };

  const visible = sessions.filter((s) => {
    if (filter !== 'all' && s.status !== filter) return false;
    if (dateFrom && s.date < dateFrom) return false;
    if (dateTo && s.date > dateTo) return false;
    if (venueId && s.venueId !== venueId) return false;
    if (kind === 'free' && !isFreeRental(s)) return false;
    if (kind === 'paid' && isFreeRental(s)) return false;
    if (playerId && !s.participants.some((p) => p.playerId === playerId)) return false;
    if (result !== 'all') {
      if (!playerId) return false;
      if (playerSessionResult(s, playerId) !== result) return false;
    }
    if (q) {
      const haystack = [
        s.date,
        formatLongDate(s.date),
        s.notes ?? '',
        s.venueName ?? '',
        ...s.participants.map((p) => p.name),
      ]
        .map(normalize)
        .join(' ');
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="page history-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">Jornadas</span>
          <h1 className="page-title">Historial de sesiones</h1>
          <p className="page-subtitle">
            Todas las jornadas guardadas en este dispositivo, separadas por día y lugar, con sus participantes, equipos,
            partidos y dinero.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setNewOpen(true)}>
          <Plus size={17} /> Nueva jornada
        </button>
      </header>

      {sessions.length === 0 ? (
        <EmptyState
          icon={<CalendarDays size={28} />}
          title="Todavía no hay sesiones"
          text="Crea la primera jornada indicando la fecha, el lugar (opcional), la duración y el costo. Después podrás agregar participantes, equipos, partidos y pagos."
        >
          <button type="button" className="btn btn-primary" onClick={() => setNewOpen(true)}>
            <Plus size={17} /> NUEVA JORNADA
          </button>
        </EmptyState>
      ) : (
        <>
          <section className="card history-controls-card">
            <div className="list-controls">
              <PillToggle<StatusFilter>
                ariaLabel="Filtrar sesiones por estado"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: 'Todas', count: counts.all },
                  { value: 'active', label: 'En curso', count: counts.active },
                  { value: 'finished', label: 'Finalizadas', count: counts.finished },
                ]}
              />
              <div className="search-box search-box-sm">
                <Search size={16} aria-hidden="true" />
                <input
                  className="input"
                  placeholder="Buscar por fecha, lugar, persona o nota…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Buscar sesión"
                />
              </div>
            </div>

            <div className="filter-grid">
              <div className="field">
                <label htmlFor="hf-from">Desde</label>
                <input id="hf-from" type="date" className="input" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="hf-to">Hasta</label>
                <input id="hf-to" type="date" className="input" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="hf-venue">Lugar</label>
                <select
                  id="hf-venue"
                  className="input"
                  value={venueId}
                  onChange={(e) => {
                    setVenueId(e.target.value);
                    if (e.target.value) setSearchParams({ venue: e.target.value }, { replace: true });
                    else setSearchParams({}, { replace: true });
                  }}
                >
                  <option value="">Todos los lugares</option>
                  {venues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="hf-player">Jugador</label>
                <select id="hf-player" className="input" value={playerId} onChange={(e) => setPlayerId(e.target.value)}>
                  <option value="">Todos</option>
                  {players.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="hf-kind">Tipo de cancha</label>
                <select id="hf-kind" className="input" value={kind} onChange={(e) => setKind(e.target.value as KindFilter)}>
                  <option value="all">Todas</option>
                  <option value="paid">Con costo</option>
                  <option value="free">Gratuitas</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="hf-result">Resultado del jugador</label>
                <select
                  id="hf-result"
                  className="input"
                  value={result}
                  onChange={(e) => setResult(e.target.value as ResultFilter)}
                  disabled={!playerId}
                  title={playerId ? undefined : 'Elige un jugador para filtrar por resultado'}
                >
                  <option value="all">Cualquier resultado</option>
                  <option value="W">Ganó la jornada</option>
                  <option value="D">Empate / mixto</option>
                  <option value="L">Perdió la jornada</option>
                </select>
              </div>
            </div>
            {hasAdvancedFilters && (
              <div className="filter-clear-row">
                <button type="button" className="link-btn" onClick={clearFilters}>
                  <X size={14} /> Limpiar filtros
                </button>
              </div>
            )}
          </section>

          {visible.length === 0 ? (
            <div className="card">
              <div className="mini-empty">
                <span className="mini-empty-icon">
                  <Search size={18} />
                </span>
                <div>
                  <strong>Sin jornadas que coincidan</strong>
                  <p>Prueba con otro rango de fechas, lugar, jugador o limpia los filtros.</p>
                </div>
              </div>
            </div>
          ) : (
            <>
              <p className="muted small history-count">
                Mostrando {visible.length} de {sessions.length} jornada{visible.length === 1 ? '' : 's'} · ordenadas de la
                más reciente a la más antigua
              </p>
              <div className="history-list">
                {visible.map((s) => (
                  <SessionCard key={s.id} session={s} index={sessions.indexOf(s)} />
                ))}
              </div>
            </>
          )}
        </>
      )}

      <div className="info-grid">
        <div className="info-card">
          <strong>
            <Wallet size={15} /> Historial congelado
          </strong>
          <p>
            Los nombres, el lugar, la puntuación y los costos quedan guardados tal como estaban en cada jornada. Cambiar
            la configuración general no altera sesiones pasadas.
          </p>
        </div>
        <div className="info-card">
          <strong>
            <Swords size={15} /> Jornadas editables
          </strong>
          <p>
            Finalizar una jornada solo indica que terminó. Puedes corregir pagos, resultados o el lugar y reabrirla si lo
            necesitas.
          </p>
        </div>
        <div className="info-card">
          <strong>
            <CalendarDays size={15} /> Varias jornadas por día
          </strong>
          <p>
            Puedes registrar una jornada en Fonavi por la mañana y otra en San Luisito por la tarde: cada una conserva su
            lugar, asistencia, equipos, partidos y caja de forma independiente.
          </p>
        </div>
      </div>

      <NewSessionModal open={newOpen} onClose={() => setNewOpen(false)} />
    </div>
  );
}
