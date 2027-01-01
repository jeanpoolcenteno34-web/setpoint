import { describe, expect, it } from 'vitest';
import { calendarMatrix, periodInfo, weekRange } from './dates';
import { findSimilarPlayers, normalizeName } from './names';
import { generateTeams } from './teams';
import { validateSetScore } from './validation';

function seededRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('generador de equipos', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];

  it('aleatorio reparte a todos y las diferencias de tamaño son como máximo 1', () => {
    const teams = generateTeams(ids, 2, seededRng(7));
    const all = teams.flatMap((t) => t.playerIds);
    expect(all.sort()).toEqual([...ids].sort());
    expect(teams).toHaveLength(2);
    expect(Math.abs(teams[0].playerIds.length - teams[1].playerIds.length)).toBeLessThanOrEqual(1);
  });

  it('con 3 equipos conserva a todos los jugadores', () => {
    const teams = generateTeams(['a', 'b', 'c', 'd', 'e'], 3, seededRng(3));
    expect(new Set(teams.flatMap((t) => t.playerIds)).size).toBe(5);
    expect(teams.map((t) => t.playerIds.length).sort()).toEqual([1, 2, 2]);
  });

  it('respeta nombres personalizados', () => {
    const teams = generateTeams(['a', 'b', 'c', 'd'], 2, seededRng(1), ['Los Lobos', 'Las Águilas']);
    expect(teams[0].name).toBe('Los Lobos');
    expect(teams[1].name).toBe('Las Águilas');
  });
});

describe('nombres y duplicados', () => {
  it('normaliza tildes, mayúsculas y espacios', () => {
    expect(normalizeName('  Juan   PÉREZ  ')).toBe('juan perez');
    expect(normalizeName('José Ángel')).toBe('jose angel');
  });

  it('detecta duplicado exacto y nombre muy parecido', () => {
    const players = [
      { id: '1', name: 'Juan Pérez' },
      { id: '2', name: 'María López' },
    ];
    const exact = findSimilarPlayers('juan  perez', players);
    expect(exact.exact?.id).toBe('1');
    const almost = findSimilarPlayers('Juan Peres', players);
    expect(almost.exact).toBeNull();
    expect(almost.similar.map((p) => p.id)).toContain('1');
    const other = findSimilarPlayers('Carlos Díaz', players);
    expect(other.exact).toBeNull();
    expect(other.similar).toHaveLength(0);
  });
});

describe('fechas y periodos', () => {
  it('semana de lunes a domingo', () => {
    // 31 dic 2026 es jueves
    expect(weekRange('2026-12-31')).toEqual({ from: '2026-12-28', to: '2027-01-03' });
    expect(periodInfo('month', '2026-12-31').from).toBe('2026-12-01');
    expect(periodInfo('month', '2026-12-31').to).toBe('2026-12-31');
    expect(periodInfo('day', '2026-12-31').label).toBe('Jueves 31 de diciembre de 2026');
  });

  it('calendario empieza en lunes y contiene 42 días', () => {
    const weeks = calendarMatrix(2026, 11); // diciembre 2026
    expect(weeks).toHaveLength(6);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    const flat = weeks.flat();
    expect(flat.some((c) => c.date === '2026-12-31' && c.inMonth)).toBe(true);
  });
});

describe('validación de marcadores', () => {
  it('acepta marcadores válidos y rechaza empates/negativos', () => {
    expect(validateSetScore(25, 20)).toBeNull();
    expect(validateSetScore(15, 0)).toBeNull();
    expect(validateSetScore(25, 25)).not.toBeNull();
    expect(validateSetScore(null, 20)).not.toBeNull();
    expect(validateSetScore(-1, 20)).not.toBeNull();
    expect(validateSetScore(12.5, 20)).not.toBeNull();
  });
});
