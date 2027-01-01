import { ChevronRight, ClipboardList, Search, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatLongDate, formatShortDate } from '../domain/dates';
import type { Incident, Session } from '../domain/types';
import { deleteManualIncident } from '../services/incidentService';
import { EmptyState, LoadingBlock, PillToggle } from '../ui/components';
import { useConfirm, useToast } from '../ui/feedback';
import { IncidentItem, incidentMatchesGroup, type IncidentGroup } from '../ui/incidents';
import { useSessions } from '../ui/hooks';

interface FlatIncident {
  incident: Incident;
  session: Session;
}

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function GlobalIncidentsPage() {
  const sessions = useSessions();
  const confirm = useConfirm();
  const { success, error: toastError } = useToast();

  const [group, setGroup] = useState<IncidentGroup>('all');
  const [sessionFilter, setSessionFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  const allIncidents = useMemo<FlatIncident[]>(() => {
    const list: FlatIncident[] = [];
    for (const s of sessions ?? []) {
      for (const inc of s.incidents) list.push({ incident: inc, session: s });
    }
    return list.sort((a, b) => (a.incident.at < b.incident.at ? 1 : a.incident.at > b.incident.at ? -1 : 0));
  }, [sessions]);

  const q = normalize(search.trim());

  const bySession = useMemo(
    () => allIncidents.filter((x) => sessionFilter === 'all' || x.session.id === sessionFilter),
    [allIncidents, sessionFilter]
  );

  const bySearch = useMemo(
    () =>
      bySession.filter((x) => {
        if (!q) return true;
        const inc = x.incident;
        const haystack = [
          inc.description,
          ...(inc.people ?? []),
          formatLongDate(x.session.date),
          formatShortDate(x.session.date),
        ];
        return haystack.some((t) => normalize(t).includes(q));
      }),
    [bySession, q]
  );

  const groupCounts = useMemo(() => {
    const c: Record<IncidentGroup, number> = { all: bySearch.length, manual: 0, money: 0, team: 0, result: 0, session: 0 };
    for (const x of bySearch) {
      if (x.incident.type === 'manual') c.manual += 1;
      if (incidentMatchesGroup(x.incident, 'money')) c.money += 1;
      if (incidentMatchesGroup(x.incident, 'team')) c.team += 1;
      if (incidentMatchesGroup(x.incident, 'result')) c.result += 1;
      if (incidentMatchesGroup(x.incident, 'session')) c.session += 1;
    }
    return c;
  }, [bySearch]);

  const visible = useMemo(
    () => bySearch.filter((x) => incidentMatchesGroup(x.incident, group)),
    [bySearch, group]
  );

  if (!sessions) return <LoadingBlock label="Cargando incidencias…" />;

  const sessionsWithIncidents = sessions.filter((s) => s.incidents.length > 0);

  const handleDelete = async (sessionId: string, incidentId: string) => {
    const ok = await confirm({
      title: '¿Eliminar esta observación?',
      message:
        'Solo se eliminan las observaciones manuales. Las incidencias automáticas (pagos, aportes, equipos, resultados, cambios) se conservan como historial de la sesión.',
      confirmLabel: 'Eliminar observación',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteManualIncident(sessionId, incidentId);
      success('Observación eliminada.');
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'No se pudo eliminar la observación.');
    }
  };

  return (
    <div className="page global-incidents-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">Trazabilidad</span>
          <h1 className="page-title">Incidencias</h1>
          <p className="page-subtitle">
            Todos los cambios y observaciones registrados en tus sesiones, del más reciente al más antiguo. Cada sesión
            conserva su propio historial.
          </p>
        </div>
      </header>

      {allIncidents.length === 0 ? (
        <EmptyState
          icon={<ClipboardList size={28} />}
          title="Aún no hay incidencias"
          text={
            sessions.length === 0
              ? 'Cuando crees una sesión y empieces a agregar participantes, pagos, equipos y resultados, cada movimiento quedará registrado aquí.'
              : 'Las sesiones aún no tienen movimientos registrados. Agrega participantes o pagos en una sesión para empezar el historial.'
          }
        >
          {sessions.length === 0 ? (
            <Link to="/historial" className="btn btn-primary">
              Ir a sesiones
            </Link>
          ) : (
            <Link to={`/sesion/${sessions[0].id}`} className="btn btn-primary">
              Abrir la sesión más reciente
            </Link>
          )}
        </EmptyState>
      ) : (
        <>
          <section className="card">
            <div className="incident-filters">
              <div className="field">
                <label htmlFor="gi-session" className="field-label">
                  Sesión
                </label>
                <select
                  id="gi-session"
                  className="input"
                  value={sessionFilter}
                  onChange={(e) => setSessionFilter(e.target.value)}
                >
                  <option value="all">Todas las sesiones ({allIncidents.length} incidencias)</option>
                  {sessionsWithIncidents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {formatLongDate(s.date)} ({s.incidents.length})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="gi-search" className="field-label">
                  Buscar
                </label>
                <div className="search-box">
                  <Search size={16} aria-hidden="true" />
                  <input
                    id="gi-search"
                    className="input"
                    placeholder="Persona, descripción o fecha…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <PillToggle<IncidentGroup>
              ariaLabel="Filtrar incidencias por tipo"
              value={group}
              onChange={setGroup}
              options={[
                { value: 'all', label: 'Todas', count: groupCounts.all },
                { value: 'manual', label: 'Observaciones', count: groupCounts.manual },
                { value: 'money', label: 'Pagos', count: groupCounts.money },
                { value: 'team', label: 'Equipos', count: groupCounts.team },
                { value: 'result', label: 'Resultados', count: groupCounts.result },
                { value: 'session', label: 'Sesión', count: groupCounts.session },
              ]}
            />
            <p className="muted small incident-count-line">
              {visible.length} de {allIncidents.length} incidencia{allIncidents.length === 1 ? '' : 's'} ·{' '}
              {sessionsWithIncidents.length} sesi{sessionsWithIncidents.length === 1 ? 'ón' : 'ones'} con movimientos
            </p>
          </section>

          {visible.length === 0 ? (
            <div className="card">
              <div className="mini-empty">
                <span className="mini-empty-icon">
                  <Search size={18} />
                </span>
                <div>
                  <strong>Sin incidencias que coincidan</strong>
                  <p>Cambia la sesión, el tipo de incidencia o el texto de búsqueda.</p>
                </div>
              </div>
            </div>
          ) : (
            <div className="global-incident-list">
              {visible.map(({ incident, session }) => (
                <section key={`${session.id}:${incident.id}`} className="card global-incident-card">
                  <div className="global-incident-head">
                    <Link to={`/sesion/${session.id}`} className="global-incident-session">
                      <span className="eyebrow">Sesión</span>
                      <strong>{formatLongDate(session.date)}</strong>
                    </Link>
                    <Link to={`/sesion/${session.id}/incidencias`} className="text-link">
                      Ver en la sesión <ChevronRight size={15} />
                    </Link>
                  </div>
                  <div className="incident-list">
                    <IncidentItem
                      incident={incident}
                      onDelete={
                        incident.type === 'manual' && incident.manual
                          ? () => void handleDelete(session.id, incident.id)
                          : undefined
                      }
                    />
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}

      <div className="info-grid">
        <div className="info-card">
          <strong>
            <TriangleAlert size={15} /> Qué se registra automáticamente
          </strong>
          <p>
            Creación y cierre de la sesión, altas y bajas de participantes, cambios de responsabilidad, aportes manuales,
            pagos, equipos, partidos, sets, alineaciones, sustituciones e impacto en el alquiler.
          </p>
        </div>
        <div className="info-card">
          <strong>Observaciones manuales</strong>
          <p>
            Puedes añadir notas libres desde la pestaña «Incidencias» de cada sesión. Solo esas observaciones manuales se
            pueden eliminar; el resto queda como historial inalterable.
          </p>
        </div>
      </div>
    </div>
  );
}
