import type { Session } from './types';

export const MAX_SCORE = 99;

export function validateSetScore(scoreA: number | null, scoreB: number | null): string | null {
  if (scoreA === null || scoreB === null || Number.isNaN(scoreA) || Number.isNaN(scoreB)) {
    return 'Ingresa ambos marcadores.';
  }
  if (!Number.isInteger(scoreA) || !Number.isInteger(scoreB)) {
    return 'Los marcadores deben ser números enteros.';
  }
  if (scoreA < 0 || scoreB < 0) return 'Los marcadores no pueden ser negativos.';
  if (scoreA > MAX_SCORE || scoreB > MAX_SCORE) return `El marcador máximo es ${MAX_SCORE}.`;
  if (scoreA === scoreB) return 'Un set no puede terminar empatado.';
  if (scoreA === 0 && scoreB === 0) return 'El marcador no puede ser 0 – 0.';
  return null;
}

export function validateLineups(session: Pick<Session, 'participants'>, lineupA: string[], lineupB: string[]): string | null {
  const ids = new Set(session.participants.map((p) => p.playerId));
  const cleanA = Array.from(new Set(lineupA));
  const cleanB = Array.from(new Set(lineupB));
  if (cleanA.length === 0) return 'La alineación del equipo A no puede estar vacía.';
  if (cleanB.length === 0) return 'La alineación del equipo B no puede estar vacía.';
  for (const id of [...cleanA, ...cleanB]) {
    if (!ids.has(id)) return 'Hay jugadores en la alineación que no pertenecen a esta sesión.';
  }
  const overlap = cleanA.filter((id) => cleanB.includes(id));
  if (overlap.length > 0) return 'Un jugador no puede estar en ambos equipos del mismo set.';
  return null;
}

export function validateTeamRoster(session: Pick<Session, 'participants'>, playerIds: string[]): string | null {
  const ids = new Set(session.participants.map((p) => p.playerId));
  const clean = Array.from(new Set(playerIds));
  if (clean.length === 0) return 'El equipo debe tener al menos un jugador.';
  for (const id of clean) {
    if (!ids.has(id)) return 'Solo puedes agregar participantes de esta sesión.';
  }
  return null;
}

export function validateMatchRosters(session: Pick<Session, 'teams'>, teamAId: string, teamBId: string): string | null {
  if (teamAId === teamBId) return 'Selecciona dos equipos diferentes.';
  const a = session.teams.find((t) => t.id === teamAId);
  const b = session.teams.find((t) => t.id === teamBId);
  if (!a || !b) return 'Uno de los equipos ya no existe en la sesión.';
  if (a.playerIds.length === 0 || b.playerIds.length === 0) return 'Ambos equipos deben tener al menos un jugador.';
  const overlap = a.playerIds.filter((id) => b.playerIds.includes(id));
  if (overlap.length > 0) return 'Los equipos comparten jugadores. Ajusta las plantillas para que no haya jugadores en ambos equipos.';
  return null;
}

export function validatePin(pin: string): string | null {
  if (!/^\d{4,6}$/.test(pin)) return 'El PIN debe tener entre 4 y 6 dígitos.';
  return null;
}
