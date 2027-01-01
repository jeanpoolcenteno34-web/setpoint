import type { Incident, IncidentChange, IncidentType, Session } from '../domain/types';

export function newId(prefix = 'id'): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID()}`;
    }
  } catch {
    // crypto.randomUUID puede no estar disponible en contextos no seguros
  }
  const rand = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export interface IncidentOptions {
  people?: string[];
  playerIds?: string[];
  changes?: IncidentChange[];
  manual?: boolean;
  at?: string;
}

/** Añade una incidencia a la sesión (en memoria; el servicio guarda después). */
export function appendIncident(session: Session, type: IncidentType, description: string, opts: IncidentOptions = {}): Incident {
  const incident: Incident = {
    id: newId('inc'),
    at: opts.at ?? nowIso(),
    type,
    description,
    ...(opts.manual ? { manual: true } : {}),
    ...(opts.people && opts.people.length ? { people: opts.people } : {}),
    ...(opts.playerIds && opts.playerIds.length ? { playerIds: opts.playerIds } : {}),
    ...(opts.changes && opts.changes.length ? { changes: opts.changes } : {}),
  };
  session.incidents.push(incident);
  session.updatedAt = nowIso();
  return incident;
}

export function touch(session: Session): void {
  session.updatedAt = nowIso();
}

export function participantName(session: Session, playerId: string): string {
  return session.participants.find((p) => p.playerId === playerId)?.name ?? 'Jugador desconocido';
}

export function listNames(session: Session, ids: string[]): string {
  return ids.map((id) => participantName(session, id)).join(', ');
}

export function setScoreLabel(scoreA: number | null, scoreB: number | null): string {
  return `${scoreA ?? '–'} – ${scoreB ?? '–'}`;
}

export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
