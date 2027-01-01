import { db } from '../db/db';
import { formatDateTime } from '../domain/dates';
import { formatSoles } from '../domain/money';
import { isPlayedSet, matchOutcome, setWinnerSide } from '../domain/stats';
import type { IncidentChange, Match, MatchSet, Session, SessionTeam } from '../domain/types';
import { validateLineups, validateMatchRosters, validateSetScore } from '../domain/validation';
import { appendIncident, assert, newId, nowIso, participantName, touch } from './common';

const MAX_SETS = 9;
const MIN_SETS = 1;

async function loadSession(id: string): Promise<Session> {
  const s = await db.sessions.get(id);
  assert(s, 'Sesión no encontrada.');
  return s;
}

function findMatch(session: Session, matchId: string): Match {
  const m = session.matches.find((x) => x.id === matchId);
  assert(m, 'Partido no encontrado.');
  return m;
}

function findSet(match: Match, setId: string): MatchSet {
  const s = match.sets.find((x) => x.id === setId);
  assert(s, 'Set no encontrado.');
  return s;
}

function getTeam(session: Session, teamId: string): SessionTeam {
  const t = session.teams.find((x) => x.id === teamId);
  assert(t, 'El equipo del partido ya no existe en la sesión.');
  return t;
}

function teamForSide(session: Session, match: Match, side: 'A' | 'B'): SessionTeam {
  return getTeam(session, side === 'A' ? match.teamAId : match.teamBId);
}

function getLineup(set: MatchSet, side: 'A' | 'B'): string[] {
  return side === 'A' ? set.lineupA : set.lineupB;
}

function setLineup(set: MatchSet, side: 'A' | 'B', ids: string[]): void {
  if (side === 'A') set.lineupA = ids;
  else set.lineupB = ids;
}

function pendingSet(number: number, lineupA: string[], lineupB: string[]): MatchSet {
  return {
    id: newId('set'),
    number,
    scoreA: null,
    scoreB: null,
    winnerSide: null,
    betCentsPerPerson: null,
    played: false,
    lineupA: [...lineupA],
    lineupB: [...lineupB],
    substitutions: [],
    playedAt: null,
  };
}

function renumber(match: Match): void {
  match.sets.forEach((s, i) => {
    s.number = i + 1;
  });
}

function sameMembers(a: string[], b: string[]): boolean {
  const sa = Array.from(new Set(a)).sort();
  const sb = Array.from(new Set(b)).sort();
  return sa.length === sb.length && sa.every((v, i) => v === sb[i]);
}

function namesOf(session: Session, ids: string[]): string {
  return ids.map((id) => participantName(session, id)).join(', ');
}

function cleanMatchName(raw: string): string {
  const name = raw.replace(/\s+/g, ' ').trim().toUpperCase();
  assert(name.length >= 1, 'El partido necesita un nombre.');
  assert(name.length <= 50, 'El nombre del partido no puede superar los 50 caracteres.');
  return name;
}

function validateScheduledAt(value: string): string {
  const d = new Date(value);
  assert(!Number.isNaN(d.getTime()), 'La fecha y hora del partido no son válidas.');
  return d.toISOString();
}

export interface CreateMatchInput {
  name: string;
  scheduledAt: string;
  teamAId: string;
  teamBId: string;
  setsCount: number;
  observations?: string;
}

export async function createMatch(sessionId: string, input: CreateMatchInput): Promise<Match> {
  const name = cleanMatchName(input.name);
  const scheduledAt = validateScheduledAt(input.scheduledAt);
  assert(
    Number.isInteger(input.setsCount) && input.setsCount >= MIN_SETS && input.setsCount <= MAX_SETS,
    `La cantidad de sets debe estar entre ${MIN_SETS} y ${MAX_SETS}.`
  );

  return db.transaction('rw', db.sessions, async () => {
    const session = await loadSession(sessionId);
    const rosterErr = validateMatchRosters(session, input.teamAId, input.teamBId);
    if (rosterErr) throw new Error(rosterErr);
    const teamA = getTeam(session, input.teamAId);
    const teamB = getTeam(session, input.teamBId);
    const lineupErr = validateLineups(session, teamA.playerIds, teamB.playerIds);
    if (lineupErr) throw new Error(lineupErr);

    const now = nowIso();
    const match: Match = {
      id: newId('match'),
      name,
      scheduledAt,
      teamAId: teamA.id,
      teamBId: teamB.id,
      sets: Array.from({ length: input.setsCount }, (_, i) =>
        pendingSet(i + 1, teamA.playerIds, teamB.playerIds)
      ),
      observations: input.observations?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    };
    session.matches.push(match);
    appendIncident(
      session,
      'match_created',
      `Se creó el partido «${name}»: ${teamA.name} vs ${teamB.name} · ${input.setsCount} set${input.setsCount === 1 ? '' : 's'}.`
    );
    await db.sessions.put(session);
    return match;
  });
}

export interface MatchInfoPatch {
  name?: string;
  scheduledAt?: string;
  observations?: string;
  setsCount?: number;
}

export async function updateMatchInfo(sessionId: string, matchId: string, patch: MatchInfoPatch): Promise<Match> {
  return db.transaction('rw', db.sessions, async () => {
    const session = await loadSession(sessionId);
    const match = findMatch(session, matchId);
    const changes: IncidentChange[] = [];
    const oldName = match.name;

    if (patch.name !== undefined) {
      const nextName = cleanMatchName(patch.name);
      if (nextName !== match.name) {
        changes.push({ label: 'Nombre', before: match.name, after: nextName });
        match.name = nextName;
      }
    }
    if (patch.scheduledAt !== undefined) {
      const nextAt = validateScheduledAt(patch.scheduledAt);
      if (nextAt !== match.scheduledAt) {
        changes.push({
          label: 'Fecha y hora',
          before: formatDateTime(match.scheduledAt),
          after: formatDateTime(nextAt),
        });
        match.scheduledAt = nextAt;
      }
    }
    if (patch.observations !== undefined) {
      const nextObs = patch.observations.trim();
      const oldObs = match.observations ?? '';
      if (nextObs !== oldObs) {
        changes.push({ label: 'Observaciones', before: oldObs || '—', after: nextObs || '—' });
        match.observations = nextObs || undefined;
      }
    }
    if (patch.setsCount !== undefined && patch.setsCount !== match.sets.length) {
      assert(
        Number.isInteger(patch.setsCount) && patch.setsCount >= MIN_SETS && patch.setsCount <= MAX_SETS,
        `La cantidad de sets debe estar entre ${MIN_SETS} y ${MAX_SETS}.`
      );
      const oldCount = match.sets.length;
      if (patch.setsCount > oldCount) {
        const last = match.sets[match.sets.length - 1];
        const teamA = teamForSide(session, match, 'A');
        const teamB = teamForSide(session, match, 'B');
        for (let n = oldCount + 1; n <= patch.setsCount; n++) {
          const lA = last ? last.lineupA : teamA.playerIds;
          const lB = last ? last.lineupB : teamB.playerIds;
          match.sets.push(pendingSet(n, lA, lB));
        }
      } else {
        const toRemove = match.sets.slice(patch.setsCount);
        const played = toRemove.find((s) => s.played || isPlayedSet(s));
        if (played) {
          throw new Error(
            `El Set ${played.number} ya tiene resultado. Elimínalo individualmente desde el detalle del partido si deseas quitarlo.`
          );
        }
        const withSubs = toRemove.find((s) => s.substitutions.length > 0);
        if (withSubs) {
          throw new Error(
            `El Set ${withSubs.number} tiene cambios registrados. Elimínalo individualmente desde el detalle del partido si deseas quitarlo.`
          );
        }
        match.sets.splice(patch.setsCount);
        renumber(match);
      }
      changes.push({ label: 'Cantidad de sets', before: `${oldCount}`, after: `${patch.setsCount}` });
    }

    if (changes.length === 0) return match;
    match.updatedAt = nowIso();
    appendIncident(session, 'match_updated', `Se actualizó el partido «${oldName}».`, { changes });
    await db.sessions.put(session);
    return match;
  });
}

export async function addSet(sessionId: string, matchId: string): Promise<Match> {
  return db.transaction('rw', db.sessions, async () => {
    const session = await loadSession(sessionId);
    const match = findMatch(session, matchId);
    assert(match.sets.length < MAX_SETS, `Un partido puede tener como máximo ${MAX_SETS} sets.`);
    const last = match.sets[match.sets.length - 1];
    const teamA = teamForSide(session, match, 'A');
    const teamB = teamForSide(session, match, 'B');
    const number = match.sets.length + 1;
    const set = pendingSet(number, last ? last.lineupA : teamA.playerIds, last ? last.lineupB : teamB.playerIds);
    match.sets.push(set);
    match.updatedAt = nowIso();
    appendIncident(session, 'set_added', `Se agregó el Set ${number} al partido «${match.name}».`);
    await db.sessions.put(session);
    return match;
  });
}

export async function deleteSet(sessionId: string, matchId: string, setId: string): Promise<Match> {
  return db.transaction('rw', db.sessions, async () => {
    const session = await loadSession(sessionId);
    const match = findMatch(session, matchId);
    const set = findSet(match, setId);
    const number = set.number;
    const changes: IncidentChange[] = [];
    if (isPlayedSet(set)) {
      const w = setWinnerSide(set);
      const resultLabel =
        set.scoreA !== null && set.scoreB !== null
          ? `${teamForSide(session, match, 'A').name} ${set.scoreA} – ${set.scoreB} ${teamForSide(session, match, 'B').name}`
          : `Ganó ${w === 'A' ? teamForSide(session, match, 'A').name : teamForSide(session, match, 'B').name}`;
      changes.push({
        label: 'Resultado',
        before: resultLabel,
        after: 'Eliminado',
      });
    }
    if (set.substitutions.length > 0) {
      changes.push({
        label: 'Cambios registrados',
        before: `${set.substitutions.length}`,
        after: 'Eliminados',
      });
    }
    match.sets = match.sets.filter((s) => s.id !== setId);
    renumber(match);
    match.updatedAt = nowIso();
    appendIncident(session, 'set_removed', `Se eliminó el Set ${number} del partido «${match.name}».`, { changes });
    await db.sessions.put(session);
    return match;
  });
}

export interface SetOutcomeInput {
  /** Equipo ganador obligatorio cuando no hay marcador. Con marcador se deriva del puntaje. */
  winnerSide?: 'A' | 'B' | null;
  scoreA?: number | null;
  scoreB?: number | null;
}

/**
 * Guarda el resultado de un set.
 * - Con marcador (25–20): se validan los puntos y el ganador se deriva.
 * - Sin marcador: solo se registra el equipo ganador (flujo simplificado).
 */
export async function saveSetOutcome(
  sessionId: string,
  matchId: string,
  setId: string,
  outcome: SetOutcomeInput
): Promise<Match> {
  const hasScore =
    outcome.scoreA !== null &&
    outcome.scoreA !== undefined &&
    outcome.scoreB !== null &&
    outcome.scoreB !== undefined &&
    Number.isInteger(outcome.scoreA) &&
    Number.isInteger(outcome.scoreB);

  let scoreA: number | null = null;
  let scoreB: number | null = null;
  let winner: 'A' | 'B';

  if (hasScore) {
    const err = validateSetScore(outcome.scoreA as number, outcome.scoreB as number);
    if (err) throw new Error(err);
    scoreA = outcome.scoreA as number;
    scoreB = outcome.scoreB as number;
    winner = scoreA > scoreB ? 'A' : 'B';
  } else {
    assert(outcome.winnerSide === 'A' || outcome.winnerSide === 'B', 'Selecciona el equipo ganador del set.');
    winner = outcome.winnerSide;
  }

  return db.transaction('rw', db.sessions, async () => {
    const session = await loadSession(sessionId);
    const match = findMatch(session, matchId);
    const set = findSet(match, setId);
    const lineupErr = validateLineups(session, set.lineupA, set.lineupB);
    if (lineupErr) throw new Error(lineupErr);
    const teamA = teamForSide(session, match, 'A');
    const teamB = teamForSide(session, match, 'B');

    const hadResult = isPlayedSet(set);
    const oldWinner = setWinnerSide(set);
    const oldA = set.scoreA;
    const oldB = set.scoreB;

    set.scoreA = scoreA;
    set.scoreB = scoreB;
    set.winnerSide = winner;
    set.played = true;
    set.playedAt = set.playedAt ?? nowIso();
    match.updatedAt = nowIso();

    const scoreText = (a: number | null, b: number | null, w: 'A' | 'B' | null) =>
      a !== null && b !== null
        ? `${teamA.name} ${a} – ${b} ${teamB.name}`
        : `Ganó ${w === 'A' ? teamA.name : w === 'B' ? teamB.name : '—'}`;

    const beforeText = scoreText(oldA, oldB, oldWinner);
    const afterText = scoreText(scoreA, scoreB, winner);

    if (hadResult && beforeText !== afterText) {
      appendIncident(session, 'set_result_corrected', `Se corrigió el resultado del Set ${set.number} (${match.name}).`, {
        changes: [{ label: 'Resultado', before: beforeText, after: afterText }],
      });
    } else if (!hadResult) {
      appendIncident(session, 'set_result', `Resultado del Set ${set.number} (${match.name}): ${afterText}.`);
    }
    await db.sessions.put(session);
    return match;
  });
}

/** Compatibilidad: guarda un set con marcador numérico. */
export async function saveSetResult(
  sessionId: string,
  matchId: string,
  setId: string,
  scoreA: number,
  scoreB: number
): Promise<Match> {
  return saveSetOutcome(sessionId, matchId, setId, { scoreA, scoreB });
}

export const MAX_BET_CENTS_PER_PERSON = 1_000_000; // S/ 10,000.00

/**
 * Fija (o quita) la apuesta por persona de un set. Es un registro entre
 * jugadores: no crea movimientos de Caja ni afecta aportes de cancha.
 */
export async function setSetBet(
  sessionId: string,
  matchId: string,
  setId: string,
  betCentsPerPerson: number | null
): Promise<Match> {
  if (betCentsPerPerson !== null) {
    assert(
      Number.isInteger(betCentsPerPerson) && betCentsPerPerson > 0 && betCentsPerPerson <= MAX_BET_CENTS_PER_PERSON,
      'Ingresa una apuesta válida por persona (mayor a S/ 0.00).'
    );
  }
  return db.transaction('rw', db.sessions, async () => {
    const session = await loadSession(sessionId);
    const match = findMatch(session, matchId);
    const set = findSet(match, setId);
    const before = set.betCentsPerPerson ?? null;
    if (before === betCentsPerPerson) return match;

    set.betCentsPerPerson = betCentsPerPerson;
    match.updatedAt = nowIso();

    appendIncident(
      session,
      'set_bet',
      betCentsPerPerson === null
        ? `Se quitó la apuesta del Set ${set.number} (${match.name}): sin apuesta.`
        : `Se fijó la apuesta del Set ${set.number} (${match.name}) en ${formatSoles(betCentsPerPerson)} por persona.`,
      {
        changes: [
          {
            label: 'Apuesta por persona',
            before: before === null ? 'Sin apuesta' : formatSoles(before),
            after: betCentsPerPerson === null ? 'Sin apuesta' : formatSoles(betCentsPerPerson),
          },
        ],
      }
    );
    await db.sessions.put(session);
    return match;
  });
}

export async function updateLineup(
  sessionId: string,
  matchId: string,
  setId: string,
  side: 'A' | 'B',
  playerIds: string[]
): Promise<Match> {
  const cleanIds = Array.from(new Set(playerIds));
  return db.transaction('rw', db.sessions, async () => {
    const session = await loadSession(sessionId);
    const match = findMatch(session, matchId);
    const set = findSet(match, setId);
    const nextA = side === 'A' ? cleanIds : set.lineupA;
    const nextB = side === 'B' ? cleanIds : set.lineupB;
    const err = validateLineups(session, nextA, nextB);
    if (err) throw new Error(err);

    const current = getLineup(set, side);
    if (sameMembers(current, cleanIds)) return match;

    const team = teamForSide(session, match, side);
    const added = cleanIds.filter((id) => !current.includes(id));
    const removed = current.filter((id) => !cleanIds.includes(id));
    const beforeNames = namesOf(session, current);
    const afterNames = namesOf(session, cleanIds);

    setLineup(set, side, cleanIds);
    match.updatedAt = nowIso();
    appendIncident(
      session,
      'lineup_changed',
      `Se modificó la alineación de ${team.name} en el Set ${set.number} (${match.name}).`,
      {
        people: [...added, ...removed].map((id) => participantName(session, id)),
        playerIds: [...added, ...removed],
        changes: [{ label: 'Alineación', before: beforeNames, after: afterNames }],
      }
    );
    await db.sessions.put(session);
    return match;
  });
}

export interface SubstitutionInput {
  matchId: string;
  setId: string;
  side: 'A' | 'B';
  playerOutId: string;
  playerInId: string;
  note?: string;
  applyToPending: boolean;
}

export interface SubstitutionResult {
  setNumber: number;
  teamName: string;
  appliedToPendingCount: number;
  rentalImpact: boolean;
}

export async function makeSubstitution(sessionId: string, input: SubstitutionInput): Promise<SubstitutionResult> {
  assert(input.playerOutId !== input.playerInId, 'El jugador que sale y el que entra deben ser diferentes.');
  return db.transaction('rw', db.sessions, async () => {
    const session = await loadSession(sessionId);
    const match = findMatch(session, input.matchId);
    const set = findSet(match, input.setId);
    const team = teamForSide(session, match, input.side);
    const otherTeam = teamForSide(session, match, input.side === 'A' ? 'B' : 'A');
    const lineup = getLineup(set, input.side);
    const opposing = getLineup(set, input.side === 'A' ? 'B' : 'A');

    const outP = session.participants.find((p) => p.playerId === input.playerOutId);
    const inP = session.participants.find((p) => p.playerId === input.playerInId);
    assert(outP, 'El jugador que sale no pertenece a esta sesión.');
    assert(
      inP,
      'El jugador que entra no está en la lista de participantes de la sesión. Agrégalo primero en «Aportes».'
    );
    assert(lineup.includes(input.playerOutId), `${outP.name} no está en la alineación de ${team.name} en el Set ${set.number}.`);
    assert(
      !lineup.includes(input.playerInId),
      `${inP.name} ya está en la alineación de ${team.name} en el Set ${set.number}.`
    );
    assert(
      !opposing.includes(input.playerInId),
      `${inP.name} está en la alineación de ${otherTeam.name} en este set. Edita primero su alineación.`
    );

    const note = (input.note ?? '').trim().slice(0, 140);
    const now = nowIso();
    const setNumber = set.number;
    const lineupBefore = namesOf(session, lineup);
    const lineupAfterIds = lineup.map((id) => (id === input.playerOutId ? input.playerInId : id));
    const lineupAfter = namesOf(session, lineupAfterIds);

    // Si la persona que entra estaba marcada como retirada, registra su reingreso.
    if (inP.leftAt) {
      inP.leftAt = null;
      appendIncident(
        session,
        'participant_returned',
        `Volvió ${inP.name} a la sesión (ingresó como cambio en el Set ${setNumber}, ${match.name}).`,
        { people: [inP.name], playerIds: [inP.playerId] }
      );
    }

    setLineup(set, input.side, lineupAfterIds);
    set.substitutions.push({
      id: newId('sub'),
      at: now,
      playerOutId: input.playerOutId,
      playerInId: input.playerInId,
      teamSide: input.side,
      note: note || undefined,
    });

    // Si se pidió, replica el cambio en sets posteriores aún no jugados del mismo partido.
    let applied = 0;
    if (input.applyToPending) {
      for (const other of match.sets) {
        if (other.number <= setNumber) continue;
        if (other.played || isPlayedSet(other)) continue;
        const otherLineup = getLineup(other, input.side);
        const otherOpposing = getLineup(other, input.side === 'A' ? 'B' : 'A');
        if (!otherLineup.includes(input.playerOutId)) continue;
        if (otherLineup.includes(input.playerInId)) continue;
        if (otherOpposing.includes(input.playerInId)) continue;
        setLineup(
          other,
          input.side,
          otherLineup.map((id) => (id === input.playerOutId ? input.playerInId : id))
        );
        applied += 1;
      }
    }
    match.updatedAt = now;

    const changes: IncidentChange[] = [{ label: 'Alineación', before: lineupBefore, after: lineupAfter }];
    if (applied > 0) {
      changes.push({
        label: 'Sets pendientes actualizados',
        before: '—',
        after: `${applied} set${applied === 1 ? '' : 's'} posterior${applied === 1 ? '' : 'es'}`,
      });
    }
    if (note) changes.push({ label: 'Observación', before: '—', after: note });

    appendIncident(
      session,
      'substitution',
      `Cambio en ${team.name} (Set ${setNumber}, ${match.name}): sale ${outP.name}, entra ${inP.name}.`,
      { people: [outP.name, inP.name], playerIds: [outP.playerId, inP.playerId], changes, at: now }
    );

    const rentalImpact = outP.pays !== inP.pays;
    if (rentalImpact) {
      appendIncident(
        session,
        'rental_impact',
        `El cambio de ${outP.name} por ${inP.name} afecta la distribución del alquiler: ${outP.name} ${
          outP.pays ? 'sí aporta' : 'no aporta'
        } y ${inP.name} ${inP.pays ? 'sí aporta' : 'no aporta'}. Revisa los responsables del alquiler.`,
        { people: [outP.name, inP.name], playerIds: [outP.playerId, inP.playerId], at: now }
      );
    }

    await db.sessions.put(session);
    return { setNumber, teamName: team.name, appliedToPendingCount: applied, rentalImpact };
  });
}

export async function deleteMatch(sessionId: string, matchId: string): Promise<void> {
  await db.transaction('rw', db.sessions, async () => {
    const session = await loadSession(sessionId);
    const match = findMatch(session, matchId);
    const teamA = teamForSide(session, match, 'A');
    const teamB = teamForSide(session, match, 'B');
    const outcome = matchOutcome(match);
    const changes: IncidentChange[] = [];
    if (outcome.hasResult) {
      changes.push({
        label: 'Resultado',
        before: `${teamA.name} ${outcome.setsA} – ${outcome.setsB} ${teamB.name}`,
        after: 'Eliminado',
      });
    }
    session.matches = session.matches.filter((m) => m.id !== matchId);
    appendIncident(session, 'match_removed', `Se eliminó el partido «${match.name}» (${teamA.name} vs ${teamB.name}).`, {
      changes,
    });
    touch(session);
    await db.sessions.put(session);
  });
}


