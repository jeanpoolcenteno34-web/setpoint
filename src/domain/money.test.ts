import { describe, expect, it } from 'vitest';
import {
  autoDueCents,
  ceilToDimeCents,
  ceilToDimeFromThousandths,
  formatSoles,
  parseMoneyToCents,
} from './money';

describe('regla de redondeo al décimo hacia arriba', () => {
  it('ejemplos del enunciado en céntimos', () => {
    expect(ceilToDimeCents(300)).toBe(300);
    expect(ceilToDimeCents(301)).toBe(310);
    expect(ceilToDimeCents(333)).toBe(340);
    expect(ceilToDimeCents(390)).toBe(390);
    expect(ceilToDimeCents(391)).toBe(400);
  });

  it('ejemplos del enunciado con milésimas (3.023 incluido)', () => {
    expect(ceilToDimeFromThousandths(3000)).toBe(3000);
    expect(ceilToDimeFromThousandths(3010)).toBe(3100);
    expect(ceilToDimeFromThousandths(3023)).toBe(3100);
    expect(ceilToDimeFromThousandths(3333)).toBe(3400);
    expect(ceilToDimeFromThousandths(3900)).toBe(3900);
    expect(ceilToDimeFromThousandths(3910)).toBe(4000);
  });

  it('S/ 60 entre 17 responsables => S/ 3.60 cada uno, total 61.20 y sobrante 1.20', () => {
    const aporte = autoDueCents(6000, 17);
    expect(aporte).toBe(360);
    expect(aporte * 17).toBe(6120);
    expect(aporte * 17 - 6000).toBe(120);
  });

  it('división exacta no sube de más', () => {
    expect(autoDueCents(6000, 15)).toBe(400);
    expect(autoDueCents(6000, 20)).toBe(300);
    expect(autoDueCents(3000, 10)).toBe(300);
    expect(autoDueCents(3000, 11)).toBe(280); // 27.27 -> 28
  });

  it('casos límite', () => {
    expect(autoDueCents(0, 10)).toBe(0);
    expect(autoDueCents(6000, 0)).toBe(0);
    expect(autoDueCents(1, 1)).toBe(10);
    expect(autoDueCents(10, 1)).toBe(10);
    expect(autoDueCents(11, 1)).toBe(20);
  });
});

describe('parseo y formato de dinero', () => {
  it('parsea montos válidos a céntimos enteros', () => {
    expect(parseMoneyToCents('60')).toBe(6000);
    expect(parseMoneyToCents('60.5')).toBe(6050);
    expect(parseMoneyToCents('60.50')).toBe(6050);
    expect(parseMoneyToCents('3,60')).toBe(360);
    expect(parseMoneyToCents('S/ 3.60')).toBe(360);
    expect(parseMoneyToCents('0.01')).toBe(1);
    expect(parseMoneyToCents('0')).toBe(0);
  });

  it('rechaza montos inválidos (más de 2 decimales, negativos, texto)', () => {
    expect(parseMoneyToCents('3.023')).toBeNull();
    expect(parseMoneyToCents('-5')).toBeNull();
    expect(parseMoneyToCents('abc')).toBeNull();
    expect(parseMoneyToCents('')).toBeNull();
    expect(parseMoneyToCents('1.234')).toBeNull();
    expect(parseMoneyToCents('12,34,56')).toBeNull();
  });

  it('formatea en soles peruanos', () => {
    expect(formatSoles(360)).toBe('S/ 3.60');
    expect(formatSoles(6120)).toBe('S/ 61.20');
    expect(formatSoles(123456)).toBe('S/ 1,234.56');
    expect(formatSoles(0)).toBe('S/ 0.00');
    expect(formatSoles(-120)).toBe('-S/ 1.20');
  });
});
