import { describe, expect, it } from 'vitest';
import { buildCashLedger, summarizeFinance } from './finance';
import { computeStats, matchOutcome } from './stats';
import type { CashMovement, Match, Session, SessionParticipant } from './types';

function participant(playerId: string, over: Partial<SessionParticipant> = {}): SessionParticipant {
  return {
    playerId,
    name: playerId.toUpperCase(),
    joinedAt: '2026-12-31T20:00:00.000Z',
    leftAt: null,
    pays: true,
    dueOverrideCents: null,
    paidCents: 0,
    paidAt: null,
    ...over,
  };
}

function set(number: number, a: number | null, b: number | null, lineupA: string[], lineupB: string[]) {
  return {
    id: `set${number}`,
    number,
    scoreA: a,
    scoreB: b,
    played: a !== null && b !== null,
    lineupA,
    lineupB,
    substitutions: [],
  };
}

function match(sets: Match['sets'], name = 'Partido 1'): Match {
  return {
    id: 'm1',
    name,
    scheduledAt: '2026-12-31T21:00:00.000Z',
    teamAId: 'A',
    teamBId: 'B',
    sets,
    createdAt: '2026-12-31T21:00:00.000Z',
    updatedAt: '2026-12-31T21:00:00.000Z',
  };
}

function session(over: Partial<Session> = {}): Session {
  return {
    id: 's1',
    date: '2026-12-31',
    status: 'active',
    createdAt: '2026-12-31T20:00:00.000Z',
    updatedAt: '2026-12-31T20:00:00.000Z',
    finishedAt: null,
    courtCostCents: 6000,
    durationMinutes: 120,
    pointsWin: 3,
    pointsDraw: 1,
    pointsLoss: 0,
    participants: [],
    teams: [],
    matches: [],
    incidents: [],
    ...over,
  };
}

describe('finanzas de la sesión', () => {
  it('calcula aporte automático, esperado, recaudado y sobrante', () => {
    const ps = Array.from({ length: 17 }, (_, i) => participant(`p${i + 1}`));
    ps[0].paidCents = 360;
    ps[1].paidCents = 360;
    ps[2].paidCents = 100;
    const s = session({ participants: ps });
    const f = summarizeFinance(s);
    expect(f.responsibleCount).toBe(17);
    expect(f.autoDueCents).toBe(360);
    expect(f.expectedTotalCents).toBe(6120);
    expect(f.collectedCents).toBe(820);
    expect(f.pendingCents).toBe(6120 - 820);
    expect(f.surplusCents).toBe(820 - 6000);
    expect(f.faltanteCents).toBe(5180);
    expect(f.fullyPaidCount).toBe(2);
    expect(f.partialCount).toBe(1);
    expect(f.unpaidCount).toBe(14);
  });

  it('respeta aportes manuales y responsables excluidos', () => {
    const ps = [participant('a'), participant('b'), participant('c', { pays: false }), participant('d')];
    ps[0].dueOverrideCents = 1000;
    ps[1].paidCents = 2500;
    const s = session({ courtCostCents: 6000, participants: ps });
    const f = summarizeFinance(s);
    expect(f.responsibleCount).toBe(3);
    expect(f.autoDueCents).toBe(2000);
    expect(f.expectedTotalCents).toBe(1000 + 2000 + 2000);
    expect(f.collectedCents).toBe(2500);
    expect(f.surplusCents).toBe(2500 - 6000);
    expect(f.hasOverrides).toBe(true);
    const c = f.perParticipant.find((p) => p.playerId === 'c')!;
    expect(c.status).toBe('na');
    expect(c.dueCents).toBe(0);
  });

  it('calcula el caso exacto del enunciado (17 responsables, S/60, todos pagan)', () => {
    const ps = Array.from({ length: 17 }, (_, i) => participant(`p${i + 1}`, { paidCents: 360 }));
    const f = summarizeFinance(session({ participants: ps }));
    expect(f.collectedCents).toBe(6120);
    expect(f.surplusCents).toBe(120);
    expect(f.pendingCents).toBe(0);
    expect(f.dueSatisfied).toBe(true);
    expect(f.fullyPaidCount).toBe(17);
  });

  it('libro de caja: saldo acumulado después de cada movimiento', () => {
    const movements: CashMovement[] = [
      { id: '1', date: '2026-12-28', createdAt: '2026-12-28T10:00:00Z', type: 'income', amountCents: 120, description: 'Sobrante 1', category: 'sobrante', auto: true },
      { id: '2', date: '2026-12-29', createdAt: '2026-12-29T10:00:00Z', type: 'income', amountCents: 80, description: 'Sobrante 2', category: 'sobrante', auto: true },
      { id: '3', date: '2026-12-30', createdAt: '2026-12-30T10:00:00Z', type: 'expense', amountCents: 50, description: 'Balón', category: 'gasto', auto: false },
    ];
    const ledger = buildCashLedger(movements);
    expect(ledger.rows.map((r) => r.balanceAfterCents)).toEqual([120, 200, 150]);
    expect(ledger.balanceCents).toBe(150);
    expect(ledger.incomeCents).toBe(200);
    expect(ledger.expenseCents).toBe(50);
  });
});

describe('estadísticas por participación real en cada set', () => {
  it('un jugador que solo juega un set suma solo el resultado de ese set', () => {
    const s = session({
      participants: ['a', 'b', 'c', 'd', 'e'].map((p) => participant(p)),
      matches: [
        match([
          set(1, 25, 20, ['a', 'b'], ['c', 'd']),
          set(2, 18, 25, ['e', 'b'], ['c', 'd']),
        ]),
      ],
    });
    const stats = computeStats([s]);
    // e solo jugó set 2 y perdió
    expect(stats.get('e')!.setsWon).toBe(0);
    expect(stats.get('e')!.setsLost).toBe(1);
    expect(stats.get('a')!.setsWon).toBe(1);
    expect(stats.get('a')!.setsLost).toBe(0);
    expect(stats.get('a')!.setsPlayed).toBe(1);
    // b jugó ambos: 1 ganado 1 perdido
    expect(stats.get('b')!.setsWon).toBe(1);
    expect(stats.get('b')!.setsLost).toBe(1);
    // partido 1-1 => empate para todos los que jugaron al menos un set
    expect(stats.get('e')!.draws).toBe(1);
    expect(stats.get('e')!.matchesPlayed).toBe(1);
    expect(stats.get('e')!.winPct).toBe(0);
    expect(stats.get('a')!.draws).toBe(1);
    expect(stats.get('a')!.points).toBe(1);
  });

  it('victoria/derrota de partido y puntos deportivos', () => {
    const s = session({
      pointsWin: 3,
      pointsDraw: 1,
      pointsLoss: 0,
      participants: ['a', 'b', 'c', 'd'].map((p) => participant(p)),
      matches: [
        match([
          set(1, 25, 15, ['a', 'b'], ['c', 'd']),
          set(2, 25, 20, ['a', 'b'], ['c', 'd']),
        ]),
      ],
    });
    const stats = computeStats([s]);
    expect(stats.get('a')!.wins).toBe(1);
    expect(stats.get('a')!.points).toBe(3);
    expect(stats.get('a')!.winPct).toBe(100);
    expect(stats.get('a')!.setWinPct).toBe(100);
    expect(stats.get('c')!.losses).toBe(1);
    expect(stats.get('c')!.points).toBe(0);
    expect(stats.get('c')!.setsWon).toBe(0);
    expect(stats.get('c')!.setsLost).toBe(2);
  });

  it('los sets pendientes o sin resultado no cuentan', () => {
    const s = session({
      participants: ['a', 'b', 'c', 'd'].map((p) => participant(p)),
      matches: [
        match([
          set(1, 25, 20, ['a', 'b'], ['c', 'd']),
          set(2, null, null, ['a', 'b'], ['c', 'd']),
        ]),
      ],
    });
    expect(matchOutcome(s.matches[0])).toMatchObject({ setsA: 1, setsB: 0, winnerSide: 'A', playedSets: 1, totalSets: 2 });
    const stats = computeStats([s]);
    expect(stats.get('a')!.setsWon).toBe(1);
    expect(stats.get('a')!.setsLost).toBe(0);
    expect(stats.get('a')!.wins).toBe(1);
    expect(stats.get('c')!.setsLost).toBe(1);
  });

  it('cada sesión usa la puntuación congelada al crearse', () => {
    const base = session({ id: 's1', participants: [participant('a'), participant('b')], pointsWin: 5 });
    base.matches = [match([set(1, 25, 10, ['a'], ['b'])])];
    const newer = session({ id: 's2', date: '2027-01-02', participants: [participant('a'), participant('b')], pointsWin: 3 });
    newer.matches = [match([set(1, 25, 10, ['a'], ['b'])], 'Partido 2')];
    const stats = computeStats([base, newer]);
    expect(stats.get('a')!.wins).toBe(2);
    expect(stats.get('a')!.points).toBe(8);
    expect(stats.get('a')!.sessionsList).toEqual(['s1', 's2']);
  });
});
