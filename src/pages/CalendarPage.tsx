import { CalendarDays, ChevronRight, Clock, MapPin, Plus, Users, Volleyball, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { NewSessionModal } from '../components/NewSessionModal';
import {
  addMonths,
  calendarMatrix,
  formatDayMonthLong,
  formatLongDate,
  formatMonthYear,
  formatShortDate,
  monthRange,
  parseDateStr,
  todayStr,
} from '../domain/dates';
import { isFreeRental, summarizeFinance } from '../domain/finance';
import { formatSoles } from '../domain/money';
import type { Session } from '../domain/types';
import { DateNav, EmptyState, LoadingBlock, SessionStatusBadge } from '../ui/components';
import { useSessions } from '../ui/hooks';

const WEEK_HEAD = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];

export function CalendarPage() {
  const sessions = useSessions();
  const today = todayStr();
  const [selectedDate, setSelectedDate] = useState(today);
  const [anchor, setAnchor] = useState(() => `${today.slice(0, 7)}-01`);
  const [newOpen, setNewOpen] = useState(false);

  const matrix = useMemo(() => {
    const d = parseDateStr(anchor);
    return calendarMatrix(d.getFullYear(), d.getMonth());
  }, [anchor]);

  const byDate = useMemo(() => {
    const map = new Map<string, Session[]>();
    for (const s of sessions ?? []) {
      const arr = map.get(s.date) ?? [];
      arr.push(s);
      map.set(s.date, arr);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    }
    return map;
  }, [sessions]);

  const monthSessions = useMemo(() => {
    const { from, to } = monthRange(anchor);
    return (sessions ?? []).filter((s) => s.date >= from && s.date <= to).sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [sessions, anchor]);

  if (!sessions) return <LoadingBlock label="Cargando calendario…" />;

  const shiftMonth = (dir: -1 | 1) => {
    const next = addMonths(anchor, dir);
    setAnchor(next);
    setSelectedDate(next);
  };

  const goToday = () => {
    setAnchor(`${today.slice(0, 7)}-01`);
    setSelectedDate(today);
  };

  const daySessions = byDate.get(selectedDate) ?? [];
  const monthLabel = formatMonthYear(anchor);
  const monthSessionCount = monthSessions.length;

  return (
    <div className="page calendar-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">Planificación</span>
          <h1 className="page-title">Calendario</h1>
          <p className="page-subtitle">
            Cada día puede tener una o varias jornadas (por ejemplo, en canchas distintas). Toca un día para verlas o
            crear otra.
          </p>
        </div>
      </header>

      <div className="calendar-layout">
        <section className="card calendar-card">
          <div className="calendar-head">
            <DateNav
              label={<span className="calendar-month">{monthLabel}</span>}
              onPrev={() => shiftMonth(-1)}
              onNext={() => shiftMonth(1)}
              onToday={goToday}
              showToday={anchor.slice(0, 7) !== today.slice(0, 7)}
            />
            <span className="calendar-month-count">
              {monthSessionCount} jornada{monthSessionCount === 1 ? '' : 's'} este mes
            </span>
          </div>

          <div className="calendar-grid" role="grid" aria-label={`Calendario de ${monthLabel}`}>
            {WEEK_HEAD.map((w) => (
              <span key={w} className="calendar-weekday" role="columnheader">
                {w}
              </span>
            ))}
            {matrix.flat().map((cell) => {
              const dayList = byDate.get(cell.date) ?? [];
              const hasActive = dayList.some((s) => s.status === 'active');
              const isToday = cell.date === today;
              const isSelected = cell.date === selectedDate;
              const cls = [
                'calendar-cell',
                cell.inMonth ? '' : 'is-outside',
                isToday ? 'is-today' : '',
                isSelected ? 'is-selected' : '',
                dayList.length ? (hasActive ? 'has-session is-active' : 'has-session is-finished') : '',
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <button
                  key={cell.date}
                  type="button"
                  className={cls}
                  onClick={() => {
                    setSelectedDate(cell.date);
                    if (!cell.inMonth) {
                      setAnchor(`${cell.date.slice(0, 7)}-01`);
                    }
                  }}
                  aria-label={`${formatLongDate(cell.date)}${dayList.length ? ` · ${dayList.length} jornada(s)` : ' · sin jornadas'}`}
                  aria-pressed={isSelected}
                >
                  <span className="calendar-daynum">{cell.day}</span>
                  {dayList.length > 0 ? (
                    <span className="calendar-mark">
                      <Volleyball size={13} />
                      <span className="calendar-mark-text">{dayList.length > 1 ? `${dayList.length} j.` : `${dayList[0].participants.length} p.`}</span>
                    </span>
                  ) : (
                    <span className="calendar-nomark" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="calendar-legend">
            <span>
              <i className="legend-dot is-active" /> Jornada en curso
            </span>
            <span>
              <i className="legend-dot is-finished" /> Jornada finalizada
            </span>
            <span>
              <i className="legend-ring" /> Hoy
            </span>
          </div>
        </section>

        <div className="calendar-side">
          <section className="card day-panel">
            <div className="card-head-row">
              <div>
                <span className="eyebrow">{selectedDate === today ? 'Hoy' : 'Día seleccionado'}</span>
                <h2 className="card-title day-panel-title">{formatDayMonthLong(selectedDate)}</h2>
                <p className="muted small">
                  {daySessions.length === 0
                    ? formatLongDate(selectedDate)
                    : `${daySessions.length} jornada${daySessions.length === 1 ? '' : 's'} · ${formatLongDate(selectedDate)}`}
                </p>
              </div>
              {daySessions.length === 1 && <SessionStatusBadge status={daySessions[0].status} />}
            </div>

            {daySessions.length > 0 ? (
              <div className="day-session-list">
                {daySessions.map((s) => {
                  const f = summarizeFinance(s);
                  const free = isFreeRental(s);
                  return (
                    <Link key={s.id} to={`/sesion/${s.id}`} className="day-session-item">
                      <div className="day-session-head">
                        <strong>{s.venueName ?? 'Jornada sin lugar'}</strong>
                        <SessionStatusBadge status={s.status} />
                      </div>
                      <div className="day-session-meta">
                        {s.startTime && (
                          <span>
                            <Clock size={13} /> {s.startTime}
                            {s.endTime ? `–${s.endTime}` : ''}
                          </span>
                        )}
                        <span>
                          <Users size={13} /> {s.participants.length}
                        </span>
                        <span>
                          <Volleyball size={13} /> {s.matches.length}
                        </span>
                        <span>
                          <Wallet size={13} /> {free ? 'Gratis' : formatSoles(s.courtCostCents)}
                        </span>
                      </div>
                      <div className="day-session-money">
                        <span>
                          Recaudado <strong>{formatSoles(f.collectedCents)}</strong>
                        </span>
                        <span className={f.surplusCents > 0 ? 'money-good' : f.surplusCents < 0 ? 'money-bad' : 'money-neutral'}>
                          {f.surplusCents >= 0 ? 'Sobrante' : 'Faltante'}{' '}
                          <strong>{formatSoles(Math.abs(f.surplusCents))}</strong>
                        </span>
                      </div>
                      <span className="day-session-open">
                        Abrir jornada <ChevronRight size={16} />
                      </span>
                    </Link>
                  );
                })}
                <button type="button" className="btn btn-secondary btn-block" onClick={() => setNewOpen(true)}>
                  <Plus size={16} /> Agregar otra jornada este día
                </button>
              </div>
            ) : (
              <>
                <div className="mini-empty">
                  <span className="mini-empty-icon">
                    <CalendarDays size={18} />
                  </span>
                  <div>
                    <strong>Sin jornadas este día</strong>
                    <p>Crea una jornada para esta fecha y empieza a organizar la actividad.</p>
                  </div>
                </div>
                <div className="day-panel-actions">
                  <button type="button" className="btn btn-primary btn-block" onClick={() => setNewOpen(true)}>
                    <Plus size={17} /> Crear jornada para este día
                  </button>
                </div>
              </>
            )}
          </section>

          <section className="card">
            <div className="card-head-row">
              <div>
                <span className="eyebrow">{monthLabel}</span>
                <h2 className="card-title">Jornadas del mes</h2>
              </div>
            </div>
            {monthSessions.length === 0 ? (
              <div className="mini-empty">
                <span className="mini-empty-icon">
                  <CalendarDays size={18} />
                </span>
                <div>
                  <strong>Sin jornadas en {monthLabel.toLowerCase()}</strong>
                  <p>Selecciona un día del calendario para crear la primera.</p>
                </div>
              </div>
            ) : (
              <ul className="month-session-list">
                {monthSessions.map((s) => {
                  const f = summarizeFinance(s);
                  const free = isFreeRental(s);
                  return (
                    <li key={s.id}>
                      <Link to={`/sesion/${s.id}`} className="month-session-row">
                        <span className="month-session-date">
                          <strong>{parseDateStr(s.date).getDate()}</strong>
                          <small>{formatShortDate(s.date).split(' ')[1]}</small>
                        </span>
                        <span className="month-session-main">
                          <strong>
                            {s.venueName ? (
                              <>
                                <MapPin size={12} /> {s.venueName}
                              </>
                            ) : (
                              formatLongDate(s.date).replace(/^\w+ /, '')
                            )}
                          </strong>
                          <small>
                            {s.participants.length} participantes · {s.matches.length}{' '}
                            {s.matches.length === 1 ? 'partido' : 'partidos'} ·{' '}
                            {free ? 'cancha gratuita' : f.surplusCents > 0 ? `sobrante ${formatSoles(f.surplusCents)}` : 'sin sobrante'}
                          </small>
                        </span>
                        <SessionStatusBadge status={s.status} />
                        <ChevronRight size={17} className="row-chevron" aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>

      {sessions.length === 0 && (
        <EmptyState
          icon={<CalendarDays size={28} />}
          title="Tu calendario está listo"
          text="Aún no hay jornadas registradas. Elige un día del calendario y pulsa «Crear jornada para este día» para comenzar."
          compact
        />
      )}

      <NewSessionModal open={newOpen} onClose={() => setNewOpen(false)} initialDate={selectedDate} />
    </div>
  );
}
