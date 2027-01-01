/**
 * Todo el dinero se maneja en céntimos enteros (S/ 1.00 = 100).
 * Nunca se usan números flotantes para calcular importes.
 */

export const CENTIMOS_POR_SOL = 100;
export const CENTIMOS_POR_DECIMO = 10;

/** Convierte un texto de soles a céntimos enteros. Acepta coma o punto decimal. */
export function parseMoneyToCents(input: string): number | null {
  if (input == null) return null;
  let raw = String(input).trim().replace(/\s/g, '');
  raw = raw.replace(/^S\/\.?/i, '');
  if (raw === '') return null;
  raw = raw.replace(',', '.');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(raw)) return null;
  const [intPart, decPart = ''] = raw.split('.');
  const cents = Number(intPart) * 100 + Number((decPart + '00').slice(0, 2));
  return Number.isSafeInteger(cents) ? cents : null;
}

/** Formatea céntimos como "S/ 1,234.56" (o "-S/ 1,234.56"). */
export function formatSoles(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  const intPart = Math.floor(abs / 100);
  const dec = String(abs % 100).padStart(2, '0');
  const intStr = intPart.toLocaleString('en-US');
  return `${sign}S/ ${intStr}.${dec}`;
}

/** Formatea céntimos sin símbolo: "3.60". */
export function formatCentsPlain(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** Convierte céntimos a texto editable "12.50". */
export function centsToInput(cents: number): string {
  return formatCentsPlain(cents);
}

/**
 * Regla obligatoria: redondear HACIA ARRIBA al siguiente múltiplo de S/ 0.10.
 * Recibe céntimos enteros y devuelve céntimos enteros.
 * 300 -> 300 | 301 -> 310 | 333 -> 340 | 390 -> 390 | 391 -> 400
 */
export function ceilToDimeCents(cents: number): number {
  if (!Number.isFinite(cents) || cents < 0) throw new Error('Monto inválido');
  return Math.ceil(cents / CENTIMOS_POR_DECIMO) * CENTIMOS_POR_DECIMO;
}

/**
 * Variante en milésimas de sol para demostrar la fórmula con decimales arbitrarios
 * del enunciado: 3000 -> 3000 (3.00); 3010 -> 3100 (3.10); 3023 -> 3100 (3.10);
 * 3333 -> 3400 (3.40); 3900 -> 3900 (3.90); 3910 -> 4000 (4.00).
 */
export function ceilToDimeFromThousandths(mils: number): number {
  if (!Number.isFinite(mils) || mils < 0) throw new Error('Monto inválido');
  return Math.ceil(mils / 100) * 100;
}

/**
 * Aporte individual automático:
 *   techo((costo total / responsables) × 10) / 10
 * en aritmética entera de céntimos: techo(costo / (10 × responsables)) × 10.
 */
export function autoDueCents(costCents: number, responsibleCount: number): number {
  if (responsibleCount <= 0) return 0;
  if (costCents <= 0) return 0;
  const cost = Math.round(costCents);
  return Math.ceil(cost / (CENTIMOS_POR_DECIMO * responsibleCount)) * CENTIMOS_POR_DECIMO;
}

/** Suma segura de céntimos. */
export function sumCents(values: number[]): number {
  return values.reduce((acc, v) => acc + v, 0);
}
