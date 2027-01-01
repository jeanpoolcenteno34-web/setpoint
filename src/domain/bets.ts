import { isPlayedSet, setWinnerSide } from './stats';
import type { MatchSet, Session } from './types';

/**
 * Apuestas por set (registro entre jugadores; NO mueven la Caja).
 *
 * Modelo simple y de suma cero:
 * - Cada jugador en cancha pone `betCentsPerPerson` (pozo = apuesta × jugadores).
 * - Los perdedores pierden exactamente la apuesta cada uno.
 * - Los ganadores se reparten el pozo en partes iguales (su ganancia neta es
 *   lo que reciben menos su propia apuesta). Si los equipos tienen distinto
 *   tamaño, la ganancia neta por ganador se ajusta y los céntimos de resto
 *   se reparten de 1 en 1 para que la suma siempre sea cero.
 */

export interface BetEntry {
  playerId: string;
  side: 'A' | 'B';
  /** Neto en céntimos: positivo = gana, negativo = pierde. */
  netCents: number;
}

export interface SetBetSettlement {
  betCentsPerPerson: number;
  potCents: number;
  winnerSide: 'A' | 'B';
  winners: BetEntry[];
  losers: BetEntry[];
  perPlayer: BetEntry[];
}

export function computeSetBet(set: MatchSet): SetBetSettlement | null {
  const bet = set.betCentsPerPerson ?? null;
  if (bet === null || !Number.isInteger(bet) || bet <= 0) return null;
  if (!isPlayedSet(set)) return null;
  const winnerSide = setWinnerSide(set);
  if (!winnerSide) return null;

  const lineupWinners = Array.from(new Set(winnerSide === 'A' ? set.lineupA : set.lineupB));
  const lineupLosers = Array.from(new Set(winnerSide === 'A' ? set.lineupB : set.lineupA));
  if (lineupWinners.length === 0 || lineupLosers.length === 0) return null;

  const winnerSideName: 'A' | 'B' = winnerSide;
  const loserSideName: 'A' | 'B' = winnerSide === 'A' ? 'B' : 'A';
  const potCents = bet * (lineupWinners.length + lineupLosers.length);
  const baseGross = Math.floor(potCents / lineupWinners.length);
  const remainder = potCents - baseGross * lineupWinners.length;

  const winners: BetEntry[] = lineupWinners.map((playerId, i) => ({
    playerId,
    side: winnerSideName,
    netCents: baseGross + (i < remainder ? 1 : 0) - bet,
  }));
  const losers: BetEntry[] = lineupLosers.map((playerId) => ({
    playerId,
    side: loserSideName,
    netCents: -bet,
  }));

  return {
    betCentsPerPerson: bet,
    potCents,
    winnerSide: winnerSideName,
    winners,
    losers,
    perPlayer: [...winners, ...losers],
  };
}

export interface PlayerBetTotals {
  playerId: string;
  /** Sets en los que apostó (jugó con apuesta registrada). */
  setsBet: number;
  /** Suma de ganancias netas positivas. */
  wonCents: number;
  /** Suma de pérdidas (positiva). */
  lostCents: number;
  /** wonCents − lostCents. */
  netCents: number;
}

/** Totales por jugador de todas las apuestas con ganador ya registrado. */
export function computeBetTotals(session: Session): PlayerBetTotals[] {
  const map = new Map<string, PlayerBetTotals>();
  const ensure = (id: string): PlayerBetTotals => {
    let t = map.get(id);
    if (!t) {
      t = { playerId: id, setsBet: 0, wonCents: 0, lostCents: 0, netCents: 0 };
      map.set(id, t);
    }
    return t;
  };

  for (const match of session.matches) {
    for (const set of match.sets) {
      const settlement = computeSetBet(set);
      if (!settlement) continue;
      for (const entry of settlement.perPlayer) {
        const t = ensure(entry.playerId);
        t.setsBet += 1;
        if (entry.netCents > 0) t.wonCents += entry.netCents;
        else if (entry.netCents < 0) t.lostCents += -entry.netCents;
        t.netCents += entry.netCents;
      }
    }
  }

  return [...map.values()].sort((a, b) => b.netCents - a.netCents);
}
