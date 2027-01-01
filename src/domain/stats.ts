import type { Match, MatchSet, PlayerStats, Session } from './types';

export interface MatchOutcome {
  setsA: number;
  setsB: number;
  playedSets: number;
  totalSets: number;
  winnerSide: 'A' | 'B' | null;
  isDraw: boolean;
  hasResult: boolean;
}

/** Indica si el set tiene un marcador numérico válido y definitorio. */
export function setHasScore(set: MatchSet): boolean {
  return (
    set.scoreA !== null &&
    set.scoreB !== null &&
    Number.isInteger(set.scoreA) &&
    Number.isInteger(set.scoreB) &&
    set.scoreA !== set.scoreB &&
    (set.scoreA > 0 || set.scoreB > 0)
  );
}

/**
 * Equipo ganador de un set. Si hay marcador válido manda el puntaje;
 * si no, se usa el ganador explícito registrado sin puntos.
 */
export function setWinnerSide(set: MatchSet): 'A' | 'B' | null {
  if (setHasScore(set)) return (set.scoreA as number) > (set.scoreB as number) ? 'A' : 'B';
  return set.winnerSide === 'A' || set.winnerSide === 'B' ? set.winnerSide : null;
}

export function isPlayedSet(set: MatchSet): boolean {
  return set.played && setWinnerSide(set) !== null;
}

export function getPlayedSets(match: Pick<Match, 'sets'>): MatchSet[] {
  return match.sets.filter(isPlayedSet);
}

export function matchOutcome(match: Pick<Match, 'sets'>): MatchOutcome {
  let setsA = 0;
  let setsB = 0;
  const played = getPlayedSets(match);
  for (const set of played) {
    const w = setWinnerSide(set);
    if (w === 'A') setsA += 1;
    else if (w === 'B') setsB += 1;
  }
  const hasResult = played.length > 0;
  return {
    setsA,
    setsB,
    playedSets: played.length,
    totalSets: match.sets.length,
    winnerSide: !hasResult || setsA === setsB ? null : setsA > setsB ? 'A' : 'B',
    isDraw: hasResult && setsA === setsB,
    hasResult,
  };
}

export function emptyStats(playerId: string): PlayerStats {
  return {
    playerId,
    sessionsList: [],
    matchesPlayed: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    setsWon: 0,
    setsLost: 0,
    setsPlayed: 0,
    points: 0,
    winPct: 0,
    setWinPct: 0,
  };
}

function ensure(map: Map<string, PlayerStats>, playerId: string): PlayerStats {
  let s = map.get(playerId);
  if (!s) {
    s = emptyStats(playerId);
    map.set(playerId, s);
  }
  return s;
}

function addSessionToPlayer(s: PlayerStats, sessionId: string) {
  if (!s.sessionsList.includes(sessionId)) s.sessionsList.push(sessionId);
}

function finalize(map: Map<string, PlayerStats>): Map<string, PlayerStats> {
  for (const s of map.values()) {
    s.setsPlayed = s.setsWon + s.setsLost;
    s.winPct = s.matchesPlayed > 0 ? (s.wins / s.matchesPlayed) * 100 : 0;
    s.setWinPct = s.setsPlayed > 0 ? (s.setsWon / s.setsPlayed) * 100 : 0;
  }
  return map;
}

/**
 * Acumula las estadísticas de una sesión.
 * - Sets: cada jugador de la alineación de un set finalizado suma el resultado de ESE set.
 * - Partidos: cada jugador que participó en al menos un set finalizado suma el resultado
 *   del partido según el equipo con el que jugó (victoria, derrota o empate).
 * - Puntos: se usan los valores congelados en la sesión (pointsWin / pointsDraw / pointsLoss).
 */
export function accumulateSession(map: Map<string, PlayerStats>, session: Session): void {
  const pointsWin = session.pointsWin;
  const pointsDraw = session.pointsDraw;
  const pointsLoss = session.pointsLoss;

  for (const p of session.participants) {
    const s = ensure(map, p.playerId);
    addSessionToPlayer(s, session.id);
  }

  for (const match of session.matches) {
    const outcome = matchOutcome(match);
    const played = getPlayedSets(match);
    if (played.length === 0) continue;
    const sideA = new Set<string>();
    const sideB = new Set<string>();

    for (const set of played) {
      const aWon = setWinnerSide(set) === 'A';
      const lineupA = Array.from(new Set(set.lineupA));
      const lineupB = Array.from(new Set(set.lineupB));
      for (const pid of lineupA) {
        const s = ensure(map, pid);
        addSessionToPlayer(s, session.id);
        if (aWon) s.setsWon += 1;
        else s.setsLost += 1;
        sideA.add(pid);
      }
      for (const pid of lineupB) {
        const s = ensure(map, pid);
        addSessionToPlayer(s, session.id);
        if (aWon) s.setsLost += 1;
        else s.setsWon += 1;
        sideB.add(pid);
      }
    }

    const players = new Set<string>([...sideA, ...sideB]);
    for (const pid of players) {
      const s = ensure(map, pid);
      addSessionToPlayer(s, session.id);
      s.matchesPlayed += 1;
      const inWinningSide =
        (outcome.winnerSide === 'A' && sideA.has(pid)) ||
        (outcome.winnerSide === 'B' && sideB.has(pid));
      if (outcome.isDraw) {
        s.draws += 1;
        s.points += pointsDraw;
      } else if (inWinningSide) {
        s.wins += 1;
        s.points += pointsWin;
      } else {
        s.losses += 1;
        s.points += pointsLoss;
      }
    }
  }
}

export function computeStats(sessions: Session[]): Map<string, PlayerStats> {
  const map = new Map<string, PlayerStats>();
  for (const session of sessions) accumulateSession(map, session);
  return finalize(map);
}

export function computeSessionStats(session: Session): Map<string, PlayerStats> {
  const map = new Map<string, PlayerStats>();
  accumulateSession(map, session);
  return finalize(map);
}

export interface RankingRow extends PlayerStats {
  sessionsAttended: number;
  name: string;
  active: boolean;
  rank: number;
}

export type RankingMetric = 'wins' | 'setsWon' | 'winPct' | 'participations' | 'points';

export function sessionsAttendedCount(stats: PlayerStats): number {
  return stats.sessionsList.length;
}

export function buildRanking(
  sessions: Session[],
  players: { id: string; name: string; active: boolean }[],
  metric: RankingMetric
): RankingRow[] {
  const statsMap = computeStats(sessions);
  const rows: RankingRow[] = [];
  for (const p of players) {
    const s = statsMap.get(p.id);
    if (!s) continue;
    const sessionsAttended = s.sessionsList.length;
    const eligible =
      metric === 'participations'
        ? sessionsAttended > 0
        : metric === 'wins' || metric === 'winPct' || metric === 'points'
          ? s.matchesPlayed > 0
          : s.setsPlayed > 0;
    if (!eligible) continue;
    rows.push({ ...s, sessionsAttended, name: p.name, active: p.active, rank: 0 });
  }
  const metricValue = (r: RankingRow): number => {
    switch (metric) {
      case 'wins':
        return r.wins;
      case 'setsWon':
        return r.setsWon;
      case 'winPct':
        return r.winPct;
      case 'participations':
        return r.sessionsAttended;
      case 'points':
        return r.points;
    }
  };
  rows.sort((a, b) => {
    const diff = metricValue(b) - metricValue(a);
    if (diff !== 0) return diff;
    if (b.matchesPlayed !== a.matchesPlayed) return b.matchesPlayed - a.matchesPlayed;
    if (b.setWinPct !== a.setWinPct) return b.setWinPct - a.setWinPct;
    return a.name.localeCompare(b.name, 'es');
  });
  let lastValue: number | null = null;
  let lastRank = 0;
  rows.forEach((r, i) => {
    const v = metricValue(r);
    if (lastValue !== null && v === lastValue) r.rank = lastRank;
    else {
      r.rank = i + 1;
      lastRank = i + 1;
      lastValue = v;
    }
  });
  return rows;
}

export function rankingValue(row: RankingRow, metric: RankingMetric): string {
  switch (metric) {
    case 'wins':
      return `${row.wins} victorias`;
    case 'setsWon':
      return `${row.setsWon} sets`;
    case 'winPct':
      return `${row.winPct.toFixed(1)}%`;
    case 'participations':
      return `${row.sessionsAttended} sesiones`;
    case 'points':
      return `${row.points} pts`;
  }
}

export function formatPct(value: number): string {
  if (!Number.isFinite(value)) return '0%';
  return `${value.toFixed(1).replace('.', ',')}%`;
}
