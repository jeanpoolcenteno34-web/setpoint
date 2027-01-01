import { db, loadSettings } from '../db/db';
import { formatLongDate, isValidDateStr, minutesToHoursLabel } from '../domain/dates';
import { formatSoles } from '../domain/money';
import type { IncidentChange, Session } from '../domain/types';
import { appendIncident, assert, newId, nowIso } from './common';
import { surplusSourceKey, syncSessionSurplus } from './sync';

export class SessionDateTakenError extends Error {
  existingId: string;
  constructor(date: string, existingId: string) {
    super(`Ya existe una sesión para el ${formatLongDate(date)}.`);
    this.name = 'SessionDateTakenError';
    this.existingId = existingId;
  }
}

export interface CreateSessionInput {
  date: string;
  durationMinutes: number;
  courtCostCents: number;
  notes?: string;
  venueId?: string | null;
  venueName?: string | null;
  rentalMode?: 'free' | 'paid';
  startTime?: string | null;
  endTime?: string | null;
}

export const MAX_COURT_COST_CENTS = 100_000_00;

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validateSessionFields(input: {
  durationMinutes?: number;
  courtCostCents?: number;
  notes?: string;
  startTime?: string | null;
  endTime?: string | null;
}): void {
  if (input.durationMinutes !== undefined) {
    if (!Number.isInteger(input.durationMinutes) || input.durationMinutes < 15 || input.durationMinutes > 720) {
      throw new Error('La duración debe estar entre 15 minutos y 12 horas.');
    }
  }
  if (input.courtCostCents !== undefined) {
    if (!Number.isInteger(input.courtCostCents) || input.courtCostCents < 0 || input.courtCostCents > MAX_COURT_COST_CENTS) {
      throw new Error('El costo de cancha debe ser un monto válido entre S/ 0.00 y S/ 100,000.00.');
    }
  }
  if (input.notes !== undefined && input.notes.length > 600) {
    throw new Error('Las observaciones no pueden superar los 600 caracteres.');
  }
  if (input.startTime !== undefined && input.startTime !== null && input.startTime !== '' && !HHMM.test(input.startTime)) {
    throw new Error('La hora de inicio no tiene un formato válido (HH:MM).');
  }
  if (input.endTime !== undefined && input.endTime !== null && input.endTime !== '' && !HHMM.test(input.endTime)) {
    throw new Error('La hora de finalización no tiene un formato válido (HH:MM).');
  }
}

export async function createSession(input: CreateSessionInput): Promise<Session> {
  assert(isValidDateStr(input.date), 'La fecha no es válida.');
  validateSessionFields(input);
  const notes = (input.notes ?? '').trim();
  const rentalMode: 'free' | 'paid' = input.rentalMode ?? (input.courtCostCents === 0 ? 'free' : 'paid');

  return db.transaction('rw', db.sessions, db.cashMovements, db.settings, async () => {
    const settings = await loadSettings();
    const now = nowIso();

    // Puede haber varias jornadas el mismo día, pero solo una activa:
    // al crear una nueva, la(s) activa(s) se finaliza(n) automáticamente.
    const activeSessions = await db.sessions.where('status').equals('active').toArray();
    for (const prev of activeSessions) {
      prev.status = 'finished';
      prev.finishedAt = now;
      appendIncident(prev, 'session_finished', 'Sesión finalizada automáticamente al iniciar una nueva jornada.');
      await db.sessions.put(prev);
      await syncSessionSurplus(prev);
    }

    const session: Session = {
      id: newId('ses'),
      date: input.date,
      status: 'active',
      createdAt: now,
      updatedAt: now,
      finishedAt: null,
      venueId: input.venueId ?? null,
      venueName: input.venueName?.trim() || null,
      rentalMode,
      startTime: input.startTime || null,
      endTime: input.endTime || null,
      courtCostCents: input.courtCostCents,
      durationMinutes: input.durationMinutes,
      notes: notes || undefined,
      collectorPlayerId: null,
      courtManagerName: null,
      courtPaidCents: null,
      surplusOwnerPlayerId: null,
      pointsWin: settings.pointsWin,
      pointsDraw: settings.pointsDraw,
      pointsLoss: settings.pointsLoss,
      participants: [],
      teams: [],
      matches: [],
      incidents: [],
    };
    const place = session.venueName ? ` en ${session.venueName}` : '';
    const costLabel = rentalMode === 'free' ? 'cancha gratuita' : `Cancha ${formatSoles(input.courtCostCents)}`;
    appendIncident(
      session,
      'session_created',
      `Sesión creada${place} · ${costLabel} · ${minutesToHoursLabel(input.durationMinutes)}.`,
      { at: now }
    );
    await db.sessions.add(session);
    await syncSessionSurplus(session);
    return session;
  });
}

export interface SessionInfoPatch {
  date?: string;
  durationMinutes?: number;
  courtCostCents?: number;
  notes?: string;
  venueId?: string | null;
  venueName?: string | null;
  rentalMode?: 'free' | 'paid';
  startTime?: string | null;
  endTime?: string | null;
  collectorPlayerId?: string | null;
  courtManagerName?: string | null;
  courtPaidCents?: number | null;
  surplusOwnerPlayerId?: string | null;
}

function orDash(v: string | null | undefined): string {
  const t = (v ?? '').toString().trim();
  return t || '—';
}

export async function updateSessionInfo(id: string, patch: SessionInfoPatch): Promise<Session> {
  if (patch.date !== undefined) assert(isValidDateStr(patch.date), 'La fecha no es válida.');
  validateSessionFields(patch);

  return db.transaction('rw', db.sessions, db.cashMovements, async () => {
    const session = await db.sessions.get(id);
    if (!session) throw new Error('Sesión no encontrada.');
    const changes: { description: string; change: IncidentChange; type?: Parameters<typeof appendIncident>[1] }[] = [];

    if (patch.date !== undefined && patch.date !== session.date) {
      changes.push({
        description: 'Se modificó la fecha de la sesión.',
        change: { label: 'Fecha', before: formatLongDate(session.date), after: formatLongDate(patch.date) },
      });
      session.date = patch.date;
    }
    if (patch.durationMinutes !== undefined && patch.durationMinutes !== session.durationMinutes) {
      changes.push({
        description: 'Se modificó la duración de la sesión.',
        change: {
          label: 'Duración',
          before: minutesToHoursLabel(session.durationMinutes),
          after: minutesToHoursLabel(patch.durationMinutes),
        },
      });
      session.durationMinutes = patch.durationMinutes;
    }
    if (patch.courtCostCents !== undefined && patch.courtCostCents !== session.courtCostCents) {
      changes.push({
        description: 'Se modificó el precio de la cancha.',
        change: {
          label: 'Costo de cancha',
          before: formatSoles(session.courtCostCents),
          after: formatSoles(patch.courtCostCents),
        },
      });
      session.courtCostCents = patch.courtCostCents;
    }
    if (patch.rentalMode !== undefined && patch.rentalMode !== (session.rentalMode ?? 'paid')) {
      changes.push({
        description:
          patch.rentalMode === 'free'
            ? 'La cancha se marcó como gratuita: no se calculan aportes de alquiler.'
            : 'La cancha volvió a tener costo de alquiler.',
        change: {
          label: 'Tipo de cancha',
          before: session.rentalMode === 'free' ? 'Gratuita' : 'Con costo',
          after: patch.rentalMode === 'free' ? 'Gratuita' : 'Con costo',
        },
      });
      session.rentalMode = patch.rentalMode;
    }
    if (patch.venueName !== undefined) {
      const nextName = (patch.venueName ?? '').trim() || null;
      const prevName = session.venueName ?? null;
      if (nextName !== prevName || patch.venueId !== undefined) {
        changes.push({
          description: nextName ? `Se asignó el lugar «${nextName}» a la sesión.` : 'Se quitó el lugar de la sesión.',
          change: { label: 'Lugar', before: orDash(prevName), after: orDash(nextName) },
          type: 'venue_changed',
        });
        session.venueName = nextName;
        session.venueId = patch.venueId ?? (nextName ? session.venueId ?? null : null);
      }
    } else if (patch.venueId !== undefined && patch.venueId !== session.venueId) {
      session.venueId = patch.venueId;
    }
    if (patch.startTime !== undefined && (patch.startTime || null) !== (session.startTime ?? null)) {
      changes.push({
        description: 'Se registró la hora de inicio.',
        change: { label: 'Hora de inicio', before: orDash(session.startTime), after: orDash(patch.startTime) },
      });
      session.startTime = patch.startTime || null;
    }
    if (patch.endTime !== undefined && (patch.endTime || null) !== (session.endTime ?? null)) {
      changes.push({
        description: 'Se registró la hora de finalización.',
        change: { label: 'Hora de fin', before: orDash(session.endTime), after: orDash(patch.endTime) },
      });
      session.endTime = patch.endTime || null;
    }
    if (patch.collectorPlayerId !== undefined && patch.collectorPlayerId !== (session.collectorPlayerId ?? null)) {
      const nameOf = (pid: string | null | undefined) =>
        pid ? session.participants.find((p) => p.playerId === pid)?.name ?? 'Participante' : null;
      changes.push({
        description: 'Se modificó el responsable de recaudación.',
        change: {
          label: 'Responsable de recaudación',
          before: orDash(nameOf(session.collectorPlayerId)),
          after: orDash(nameOf(patch.collectorPlayerId)),
        },
        type: 'collector_changed',
      });
      session.collectorPlayerId = patch.collectorPlayerId;
      if (!session.surplusOwnerPlayerId) session.surplusOwnerPlayerId = patch.collectorPlayerId;
    }
    if (patch.courtManagerName !== undefined || patch.courtPaidCents !== undefined) {
      const nextManager = patch.courtManagerName !== undefined ? (patch.courtManagerName ?? '').trim().toUpperCase() : session.courtManagerName ?? '';
      const nextPaid = patch.courtPaidCents !== undefined ? patch.courtPaidCents : session.courtPaidCents ?? null;
      const prevManager = session.courtManagerName ?? '';
      const prevPaid = session.courtPaidCents ?? null;
      if (nextManager !== prevManager || nextPaid !== prevPaid) {
        changes.push({
          description: 'Se actualizó el pago al encargado de la cancha.',
          change: {
            label: 'Encargado / monto entregado',
            before: `${orDash(prevManager)} · ${prevPaid != null ? formatSoles(prevPaid) : '—'}`,
            after: `${orDash(nextManager)} · ${nextPaid != null ? formatSoles(nextPaid) : '—'}`,
          },
          type: 'court_payment',
        });
        session.courtManagerName = nextManager || null;
        session.courtPaidCents = nextPaid;
      }
    }
    if (patch.surplusOwnerPlayerId !== undefined && patch.surplusOwnerPlayerId !== (session.surplusOwnerPlayerId ?? null)) {
      const nameOfOwner = (pid: string | null | undefined) =>
        pid ? session.participants.find((p) => p.playerId === pid)?.name ?? 'Participante' : null;
      changes.push({
        description: 'Se modificó el responsable del sobrante.',
        change: {
          label: 'Responsable del sobrante',
          before: orDash(nameOfOwner(session.surplusOwnerPlayerId)),
          after: orDash(nameOfOwner(patch.surplusOwnerPlayerId)),
        },
      });
      session.surplusOwnerPlayerId = patch.surplusOwnerPlayerId;
    }
    if (patch.notes !== undefined) {
      const newNotes = patch.notes.trim();
      const oldNotes = session.notes ?? '';
      if (newNotes !== oldNotes) {
        changes.push({
          description: 'Se actualizaron las observaciones de la sesión.',
          change: { label: 'Observaciones', before: oldNotes || '—', after: newNotes || '—' },
        });
        session.notes = newNotes || undefined;
      }
    }
    if (changes.length === 0) return session;
    for (const c of changes) {
      appendIncident(session, c.type ?? 'session_updated', c.description, { changes: [c.change] });
    }
    await db.sessions.put(session);
    await syncSessionSurplus(session);
    return session;
  });
}

export async function finishSession(id: string): Promise<Session> {
  return db.transaction('rw', db.sessions, db.cashMovements, async () => {
    const session = await db.sessions.get(id);
    if (!session) throw new Error('Sesión no encontrada.');
    if (session.status === 'finished') return session;
    session.status = 'finished';
    session.finishedAt = nowIso();
    appendIncident(session, 'session_finished', 'Sesión finalizada.');
    await db.sessions.put(session);
    await syncSessionSurplus(session);
    return session;
  });
}

/** Reabre una sesión finalizada. Si había otra activa, se finaliza automáticamente. */
export async function reopenSession(id: string): Promise<Session> {
  return db.transaction('rw', db.sessions, db.cashMovements, async () => {
    const session = await db.sessions.get(id);
    if (!session) throw new Error('Sesión no encontrada.');
    if (session.status === 'active') return session;
    const now = nowIso();
    const others = await db.sessions.where('status').equals('active').toArray();
    for (const other of others) {
      if (other.id === id) continue;
      other.status = 'finished';
      other.finishedAt = now;
      appendIncident(other, 'session_finished', 'Sesión finalizada automáticamente al reabrir otra jornada.');
      await db.sessions.put(other);
      await syncSessionSurplus(other);
    }
    session.status = 'active';
    session.finishedAt = null;
    appendIncident(session, 'session_reopened', 'Sesión reabierta.', { at: now });
    await db.sessions.put(session);
    await syncSessionSurplus(session);
    return session;
  });
}

export async function deleteSession(id: string): Promise<void> {
  await db.transaction('rw', db.sessions, db.cashMovements, async () => {
    const session = await db.sessions.get(id);
    if (!session) return;
    await db.sessions.delete(id);
    const key = surplusSourceKey(id);
    const autoMovements = await db.cashMovements.where('sourceKey').equals(key).toArray();
    for (const m of autoMovements) await db.cashMovements.delete(m.id);
    const linked = await db.cashMovements.where('sessionId').equals(id).toArray();
    for (const m of linked) {
      if (m.auto) continue;
      await db.cashMovements.update(m.id, { sessionId: null, sessionDate: m.sessionDate ?? session.date });
    }
  });
}
