import { db } from '../db/db';
import { ATTENDANCE_META, attendanceOf } from '../domain/attendance';
import { dueFor, payStatusFor, payStatusLabel, summarizeFinance } from '../domain/finance';
import { formatSoles } from '../domain/money';
import { cleanName, findSimilarPlayers, normalizeName, validatePlayerName } from '../domain/names';
import type { AttendanceStatus, IncidentChange, Player, Session, SessionParticipant } from '../domain/types';
import { appendIncident, assert, newId, nowIso } from './common';
import { syncSessionSurplus } from './sync';

const MAX_AMOUNT_CENTS = 10_000_000;

async function loadSession(id: string): Promise<Session> {
  const s = await db.sessions.get(id);
  assert(s, 'Sesión no encontrada.');
  return s;
}

function findParticipant(session: Session, playerId: string): SessionParticipant {
  const p = session.participants.find((x) => x.playerId === playerId);
  assert(p, 'El participante no pertenece a esta sesión.');
  return p;
}

/** Agrega participantes ya registrados. Devuelve la sesión actualizada. */
export async function addExistingParticipants(sessionId: string, playerIds: string[]): Promise<Session> {
  return db.transaction('rw', db.sessions, db.cashMovements, db.players, async () => {
    const session = await loadSession(sessionId);
    const ids = Array.from(new Set(playerIds));
    let added = false;
    for (const pid of ids) {
      if (session.participants.some((p) => p.playerId === pid)) continue;
      const player = await db.players.get(pid);
      if (!player) continue;
      session.participants.push({
        playerId: player.id,
        name: player.name,
        joinedAt: nowIso(),
        updatedAt: nowIso(),
        arrivedAt: nowIso(),
        leftAt: null,
        attendance: 'present',
        pays: true,
        dueOverrideCents: null,
        paidCents: 0,
        paidAt: null,
      });
      appendIncident(session, 'participant_added', `Ingresó ${player.name} a la sesión.`, {
        people: [player.name],
        playerIds: [player.id],
      });
      added = true;
    }
    if (!added) return session;
    await syncSessionSurplus(session);
    await db.sessions.put(session);
    return session;
  });
}

/**
 * Crea un jugador nuevo y lo agrega a la sesión sin salir de ella.
 * Bloquea duplicados exactos y, salvo allowSimilar, nombres muy parecidos.
 */
export async function addNewPlayerToSession(
  sessionId: string,
  rawName: string,
  opts: { allowSimilar?: boolean } = {}
): Promise<{ player: Player; session: Session }> {
  const name = cleanName(rawName).toUpperCase();
  const validation = validatePlayerName(name);
  if (validation) throw new Error(validation);

  return db.transaction('rw', db.sessions, db.cashMovements, db.players, async () => {
    const session = await loadSession(sessionId);
    const all = await db.players.toArray();
    const res = findSimilarPlayers(name, all);
    if (res.exact) throw new Error(`Ya existe un jugador llamado "${res.exact.name}".`);
    if (res.similar.length > 0 && !opts.allowSimilar) {
      throw new Error(`El nombre se parece a "${res.similar[0].name}", que ya existe.`);
    }
    const player: Player = {
      id: newId('ply'),
      name,
      normName: normalizeName(name),
      createdAt: nowIso(),
      active: true,
    };
    await db.players.add(player);
    session.participants.push({
      playerId: player.id,
      name: player.name,
      joinedAt: nowIso(),
      updatedAt: nowIso(),
      arrivedAt: nowIso(),
      leftAt: null,
      attendance: 'present',
      pays: true,
      dueOverrideCents: null,
      paidCents: 0,
      paidAt: null,
      addedNew: true,
    });
    appendIncident(session, 'player_created', `Se registró a ${name} como jugador nuevo.`, {
      people: [name],
      playerIds: [player.id],
    });
    appendIncident(session, 'participant_added', `Ingresó ${name} a la sesión (nuevo jugador).`, {
      people: [name],
      playerIds: [player.id],
    });
    await syncSessionSurplus(session);
    await db.sessions.put(session);
    return { player, session };
  });
}

/** Quita a un participante si no está en equipos, alineaciones ni cambios. */
export async function removeParticipant(sessionId: string, playerId: string): Promise<Session> {
  return db.transaction('rw', db.sessions, db.cashMovements, async () => {
    const session = await loadSession(sessionId);
    const p = findParticipant(session, playerId);
    const team = session.teams.find((t) => t.playerIds.includes(playerId));
    if (team) {
      throw new Error(`No se puede quitar a ${p.name}: pertenece al equipo «${team.name}». Retíralo del equipo primero.`);
    }
    const match = session.matches.find((m) =>
      m.sets.some(
        (s) =>
          s.lineupA.includes(playerId) ||
          s.lineupB.includes(playerId) ||
          s.substitutions.some((sub) => sub.playerInId === playerId || sub.playerOutId === playerId)
      )
    );
    if (match) {
      throw new Error(
        `No se puede quitar a ${p.name}: figura en alineaciones o cambios del partido «${match.name}». Edita la alineación o realiza un cambio primero.`
      );
    }
    const changes: IncidentChange[] = [];
    if (p.paidCents > 0) {
      changes.push({ label: 'Pago registrado', before: formatSoles(p.paidCents), after: 'Eliminado' });
    }
    session.participants = session.participants.filter((x) => x.playerId !== playerId);
    appendIncident(session, 'participant_removed', `Se eliminó a ${p.name} de la sesión.`, {
      people: [p.name],
      playerIds: [p.playerId],
      changes,
    });
    await syncSessionSurplus(session);
    await db.sessions.put(session);
    return session;
  });
}

/** Registra retiro o reingreso sin eliminar a la persona de la sesión. */
export async function setParticipantLeft(sessionId: string, playerId: string, left: boolean): Promise<Session> {
  return db.transaction('rw', db.sessions, async () => {
    const session = await loadSession(sessionId);
    const p = findParticipant(session, playerId);
    if (left && p.leftAt) return session;
    if (!left && !p.leftAt) return session;
    const now = nowIso();
    p.leftAt = left ? now : null;
    p.updatedAt = now;
    if (left) {
      p.attendance = 'left';
      p.arrivedAt = p.arrivedAt ?? p.joinedAt;
    } else if (attendanceOf(p) === 'left') {
      p.attendance = 'present';
    }
    appendIncident(
      session,
      left ? 'participant_left' : 'participant_returned',
      left ? `Se registró el retiro de ${p.name}.` : `Se registró el reingreso de ${p.name} a la sesión.`,
      { people: [p.name], playerIds: [p.playerId] }
    );
    await db.sessions.put(session);
    return session;
  });
}

/**
 * Registra el estado de asistencia de un participante.
 * La asistencia es independiente de la responsabilidad de pago y de la participación deportiva.
 */
export async function setAttendance(
  sessionId: string,
  playerId: string,
  status: AttendanceStatus
): Promise<Session> {
  return db.transaction('rw', db.sessions, async () => {
    const session = await loadSession(sessionId);
    const p = findParticipant(session, playerId);
    const before = attendanceOf(p);
    if (before === status) return session;
    const now = nowIso();

    p.attendance = status;
    p.updatedAt = now;
    if (status === 'present' || status === 'late') {
      p.arrivedAt = p.arrivedAt ?? now;
      // Si se corrige un retiro, la persona vuelve a estar en la jornada.
      if (before === 'left') p.leftAt = null;
    }
    if (status === 'left') {
      p.arrivedAt = p.arrivedAt ?? p.joinedAt;
      p.leftAt = p.leftAt ?? now;
    }

    const change: IncidentChange = {
      label: 'Asistencia',
      before: ATTENDANCE_META[before].label,
      after: ATTENDANCE_META[status].label,
    };
    appendIncident(
      session,
      'attendance_changed',
      `Asistencia de ${p.name}: ${ATTENDANCE_META[before].label} → ${ATTENDANCE_META[status].label}.`,
      { people: [p.name], playerIds: [p.playerId], changes: [change] }
    );
    await db.sessions.put(session);
    return session;
  });
}

/** Incluye o excluye a un participante del pago del alquiler. */
export async function setParticipantPays(sessionId: string, playerId: string, pays: boolean): Promise<Session> {
  return db.transaction('rw', db.sessions, db.cashMovements, async () => {
    const session = await loadSession(sessionId);
    const p = findParticipant(session, playerId);
    if (p.pays === pays) return session;
    const before = summarizeFinance(session);
    const wasPays = p.pays;
    p.pays = pays;
    p.updatedAt = nowIso();
    let removedPayment = 0;
    if (!pays) {
      p.dueOverrideCents = null;
      delete p.overrideNote;
      if (p.paidCents > 0) {
        removedPayment = p.paidCents;
        p.paidCents = 0;
        p.paidAt = null;
      }
    }
    const after = summarizeFinance(session);
    const changes: IncidentChange[] = [
      { label: 'Responsable del alquiler', before: wasPays ? 'Sí' : 'No', after: pays ? 'Sí' : 'No' },
      { label: 'Aporte automático', before: formatSoles(before.autoDueCents), after: formatSoles(after.autoDueCents) },
    ];
    if (removedPayment > 0) {
      changes.push({ label: 'Pago registrado', before: formatSoles(removedPayment), after: 'Eliminado (ya no aporta)' });
    }
    appendIncident(
      session,
      'responsibility_changed',
      `Se modificó la lista de responsables del alquiler: ${p.name} ${pays ? 'ahora paga la cancha' : 'ya no paga la cancha'}.`,
      { people: [p.name], playerIds: [p.playerId], changes }
    );
    await syncSessionSurplus(session);
    await db.sessions.put(session);
    return session;
  });
}

/** Corrige manualmente el aporte individual o lo devuelve al cálculo automático. */
export async function setDueOverride(
  sessionId: string,
  playerId: string,
  overrideCents: number | null,
  note?: string
): Promise<Session> {
  if (overrideCents !== null) {
    assert(
      Number.isInteger(overrideCents) && overrideCents >= 0 && overrideCents <= MAX_AMOUNT_CENTS,
      'Ingresa un aporte manual válido (máximo S/ 100,000.00).'
    );
  }
  return db.transaction('rw', db.sessions, db.cashMovements, async () => {
    const session = await loadSession(sessionId);
    const p = findParticipant(session, playerId);
    assert(p.pays, 'Primero marca a la persona como responsable del alquiler.');
    const hadOverride = p.dueOverrideCents !== null && p.dueOverrideCents !== undefined;
    const cleanNote = (note ?? '').trim().slice(0, 140);
    if (overrideCents === null && !hadOverride) return session;
    if (overrideCents !== null && hadOverride && p.dueOverrideCents === overrideCents && (p.overrideNote ?? '') === cleanNote) {
      return session;
    }
    const beforeDue = dueFor(session, p);
    p.dueOverrideCents = overrideCents;
    p.overrideNote = overrideCents === null ? undefined : cleanNote || undefined;
    p.updatedAt = nowIso();
    const afterDue = dueFor(session, p);

    const changes: IncidentChange[] = [
      { label: 'Aporte individual', before: formatSoles(beforeDue), after: formatSoles(afterDue) },
      {
        label: 'Tipo de cálculo',
        before: hadOverride ? 'Manual' : 'Automático',
        after: overrideCents === null ? 'Automático' : 'Manual',
      },
    ];
    if (overrideCents !== null && cleanNote) changes.push({ label: 'Motivo', before: '—', after: cleanNote });
    appendIncident(
      session,
      'contribution_changed',
      overrideCents === null
        ? `Se restauró el aporte automático de ${p.name}.`
        : `Se corrigió manualmente el aporte de ${p.name}.`,
      { people: [p.name], playerIds: [p.playerId], changes }
    );
    await syncSessionSurplus(session);
    await db.sessions.put(session);
    return session;
  });
}

/** Registra/actualiza el monto pagado por un responsable. */
export async function setParticipantPaid(sessionId: string, playerId: string, amountCents: number): Promise<Session> {
  assert(
    Number.isInteger(amountCents) && amountCents >= 0 && amountCents <= MAX_AMOUNT_CENTS,
    'Ingresa un monto pagado válido (máximo S/ 100,000.00).'
  );
  return db.transaction('rw', db.sessions, db.cashMovements, async () => {
    const session = await loadSession(sessionId);
    const p = findParticipant(session, playerId);
    assert(p.pays, 'Esta persona no es responsable del alquiler.');
    const beforePaid = p.paidCents;
    if (beforePaid === amountCents && (amountCents > 0) === Boolean(p.paidAt)) return session;
    const due = dueFor(session, p);
    const oldStatus = payStatusFor(true, due, beforePaid);
    const newStatus = payStatusFor(true, due, amountCents);
    p.paidCents = amountCents;
    p.paidAt = amountCents > 0 ? nowIso() : null;
    p.updatedAt = nowIso();

    let description: string;
    if (amountCents === 0) description = `Se marcó como pendiente el aporte de ${p.name}.`;
    else if (beforePaid === 0) description = `Se registró el pago de ${p.name}.`;
    else description = `Se actualizó el pago de ${p.name}.`;
    appendIncident(session, 'payment_changed', description, {
      people: [p.name],
      playerIds: [p.playerId],
      changes: [
        { label: 'Pagado', before: formatSoles(beforePaid), after: formatSoles(amountCents) },
        { label: 'Estado', before: payStatusLabel(oldStatus), after: payStatusLabel(newStatus) },
      ],
    });
    await syncSessionSurplus(session);
    await db.sessions.put(session);
    return session;
  });
}
