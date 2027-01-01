import { describe, expect, it } from 'vitest';
import { computeBetTotals, computeSetBet } from './bets';
import type { MatchSet, Session } from './types';

function makeSet(partial: Partial<MatchSet>): MatchSet {
  return {
    id: 'set1',
    number: 1,
    scoreA: null,
    scoreB: null,
    winnerSide: null,
    betCentsPerPerson: null,
    played: false,
    lineupA: [],
    lineupB: [],
    substitutions: [],
    playedAt: null,
    ...partial,
  };
}

describe('apuestas por set', () => {
  it('equipos iguales: ganador gana la apuesta y perdedor la pierde (suma cero)', () => {
    const s = makeSet({
      played: true,
      winnerSide: 'A',
      betCentsPerPerson: 500,
      lineupA: ['a', 'b', 'c'],
      lineupB: ['d', 'e', 'f'],
    });
    const out = computeSetBet(s)!;
    expect(out.potCents).toBe(3000);
    expect(out.winners.map((w) => w.netCents)).toEqual([500, 500, 500]);
    expect(out.losers.map((l) => l.netCents)).toEqual([-500, -500, -500]);
    expect(out.perPlayer.reduce((acc, e) => acc + e.netCents, 0)).toBe(0);
  });

  it('equipos desiguales: el pozo se reparte entre ganadores y la suma sigue en cero', () => {
    const s = makeSet({
      played: true,
      winnerSide: 'A',
      betCentsPerPerson: 1000,
      lineupA: ['a', 'b'],
      lineupB: ['c', 'd', 'e'],
    });
    const out = computeSetBet(s)!;
    expect(out.potCents).toBe(5000);
    expect(out.winners.map((w) => w.netCents)).toEqual([1500, 1500]);
    expect(out.losers.map((l) => l.netCents)).toEqual([-1000, -1000, -1000]);
    expect(out.perPlayer.reduce((acc, e) => acc + e.netCents, 0)).toBe(0);
  });

  it('sin apuesta o sin ganador no hay liquidación', () => {
    expect(computeSetBet(makeSet({ played: true, winnerSide: 'A', lineupA: ['a'], lineupB: ['b'] }))).toBeNull();
    expect(
      computeSetBet(makeSet({ played: false, betCentsPerPerson: 500, lineupA: ['a'], lineupB: ['b'] }))
    ).toBeNull();
    expect(
      computeSetBet(makeSet({ played: true, betCentsPerPerson: 500, lineupA: [], lineupB: ['b'] }))
    ).toBeNull();
  });

  it('los totales por jugador suman correctamente entre varios sets', () => {
    const session = {
      id: 'ses1',
      date: '2026-12-31',
      status: 'finished',
      createdAt: '',
      updatedAt: '',
      courtCostCents: 0,
      durationMinutes: 120,
      pointsWin: 3,
      pointsDraw: 1,
      pointsLoss: 0,
      participants: [],
      teams: [],
      incidents: [],
      matches: [
        {
          id: 'm1',
          name: 'PARTIDO 1',
          scheduledAt: '',
          teamAId: 'ta',
          teamBId: 'tb',
          createdAt: '',
          updatedAt: '',
          sets: [
            makeSet({ id: 's1', played: true, winnerSide: 'A', betCentsPerPerson: 500, lineupA: ['a', 'b'], lineupB: ['c', 'd'] }),
            makeSet({ id: 's2', number: 2, played: true, winnerSide: 'B', betCentsPerPerson: 300, lineupA: ['a', 'c'], lineupB: ['b', 'd'] }),
          ],
        },
      ],
    } as unknown as Session;

    const totals = computeBetTotals(session);
    const byId = new Map(totals.map((t) => [t.playerId, t]));
    // a: ganó 500 (set1), perdió 300 (set2)
    expect(byId.get('a')).toMatchObject({ setsBet: 2, wonCents: 500, lostCents: 300, netCents: 200 });
    // c: perdió 500 (set1), perdió 300 (set2)
    expect(byId.get('c')).toMatchObject({ setsBet: 2, wonCents: 0, lostCents: 800, netCents: -800 });
    expect(totals.reduce((acc, t) => acc + t.netCents, 0)).toBe(0);
  });
});
