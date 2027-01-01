export const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export const WEEKDAYS_SHORT = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
export const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
];
export const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Fecha local YYYY-MM-DD. */
export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function todayStr(now: Date = new Date()): string {
  return toDateStr(now);
}

export function parseDateStr(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function isValidDateStr(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = parseDateStr(s);
  return toDateStr(d) === s;
}

export function addDays(dateStr: string, days: number): string {
  const d = parseDateStr(dateStr);
  d.setDate(d.getDate() + days);
  return toDateStr(d);
}

export function addMonths(dateStr: string, months: number): string {
  const d = parseDateStr(dateStr);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return toDateStr(d);
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "Jueves 31 de diciembre de 2026" */
export function formatLongDate(dateStr: string): string {
  const d = parseDateStr(dateStr);
  return cap(`${WEEKDAYS[d.getDay()]} ${d.getDate()} de ${MONTHS[d.getMonth()]} de ${d.getFullYear()}`);
}

/** "Jueves 31 de diciembre" (sin año) */
export function formatDayMonthLong(dateStr: string): string {
  const d = parseDateStr(dateStr);
  return cap(`${WEEKDAYS[d.getDay()]} ${d.getDate()} de ${MONTHS[d.getMonth()]}`);
}

/** "31 dic 2026" */
export function formatShortDate(dateStr: string): string {
  const d = parseDateStr(dateStr);
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

/** "31 dic" */
export function formatDayMonth(dateStr: string): string {
  const d = parseDateStr(dateStr);
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

/** "Jue 31" */
export function formatWeekdayDay(dateStr: string): string {
  const d = parseDateStr(dateStr);
  return `${cap(WEEKDAYS_SHORT[d.getDay()])} ${d.getDate()}`;
}

export function formatMonthYear(dateStr: string): string {
  const d = parseDateStr(dateStr);
  return cap(`${MONTHS[d.getMonth()]} ${d.getFullYear()}`);
}

/** "8:42 p. m." a partir de ISO. */
export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  let h = d.getHours();
  const m = pad2(d.getMinutes());
  const suffix = h >= 12 ? 'p. m.' : 'a. m.';
  h = h % 12;
  if (h === 0) h = 12;
  return `${h}:${m} ${suffix}`;
}

/** "31/12/2026 08:42 p. m." */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${formatTime(iso)}`;
}

/** Valor para <input type="datetime-local"> en hora local. */
export function toDateTimeLocalValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function fromDateTimeLocalValue(value: string): string {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

/** Combina una fecha YYYY-MM-DD con la hora actual. */
export function atTimeOnDate(dateStr: string, ref: Date = new Date()): string {
  const d = parseDateStr(dateStr);
  d.setHours(ref.getHours(), ref.getMinutes(), 0, 0);
  return d.toISOString();
}

/** Semana de lunes a domingo que contiene la fecha. */
export function weekRange(anchor: string): { from: string; to: string } {
  const d = parseDateStr(anchor);
  const offset = (d.getDay() + 6) % 7; // lunes = 0
  const from = addDays(anchor, -offset);
  return { from, to: addDays(from, 6) };
}

export function monthRange(anchor: string): { from: string; to: string } {
  const d = parseDateStr(anchor);
  const y = d.getFullYear();
  const m = d.getMonth();
  const from = `${y}-${pad2(m + 1)}-01`;
  const last = new Date(y, m + 1, 0).getDate();
  return { from, to: `${y}-${pad2(m + 1)}-${pad2(last)}` };
}

export function yearRange(anchor: string): { from: string; to: string } {
  const y = parseDateStr(anchor).getFullYear();
  return { from: `${y}-01-01`, to: `${y}-12-31` };
}

export type PeriodKind = 'day' | 'week' | 'month' | 'year' | 'all';

export interface PeriodInfo {
  kind: PeriodKind;
  from: string | null;
  to: string | null;
  label: string;
  sublabel?: string;
}

export function periodInfo(kind: PeriodKind, anchor: string): PeriodInfo {
  switch (kind) {
    case 'day': {
      const d = parseDateStr(anchor);
      return {
        kind,
        from: anchor,
        to: anchor,
        label: formatLongDate(anchor),
        sublabel: `${d.getFullYear()}`,
      };
    }
    case 'week': {
      const { from, to } = weekRange(anchor);
      const sameYear = from.slice(0, 4) === to.slice(0, 4);
      const label = sameYear
        ? `${formatDayMonth(from)} – ${formatDayMonth(to)} ${to.slice(0, 4)}`
        : `${formatDayMonth(from)} ${from.slice(0, 4)} – ${formatDayMonth(to)} ${to.slice(0, 4)}`;
      return { kind, from, to, label };
    }
    case 'month': {
      const { from, to } = monthRange(anchor);
      return { kind, from, to, label: formatMonthYear(from) };
    }
    case 'year': {
      const { from, to } = yearRange(anchor);
      return { kind, from, to, label: from.slice(0, 4) };
    }
    default:
      return { kind: 'all', from: null, to: null, label: 'Historial completo' };
  }
}

export function shiftPeriod(kind: PeriodKind, anchor: string, dir: -1 | 1): string {
  switch (kind) {
    case 'day':
      return addDays(anchor, dir);
    case 'week':
      return addDays(anchor, 7 * dir);
    case 'month': {
      const { from } = monthRange(anchor);
      return addMonths(from, dir);
    }
    case 'year': {
      const y = Number(anchor.slice(0, 4)) + dir;
      return `${y}${anchor.slice(4)}`;
    }
    default:
      return anchor;
  }
}

export function isCurrentPeriod(kind: PeriodKind, anchor: string, today: string = todayStr()): boolean {
  if (kind === 'all') return true;
  const a = periodInfo(kind, anchor);
  const t = periodInfo(kind, today);
  return a.from === t.from && a.to === t.to;
}

export function dateInPeriod(dateStr: string, kind: PeriodKind, anchor: string): boolean {
  const p = periodInfo(kind, anchor);
  if (!p.from || !p.to) return true;
  return dateStr >= p.from && dateStr <= p.to;
}

export interface CalendarCell {
  date: string;
  day: number;
  inMonth: boolean;
}

/** Matriz de 6 semanas (42 días), empezando en lunes. */
export function calendarMatrix(year: number, monthIndex: number): CalendarCell[][] {
  const first = new Date(year, monthIndex, 1, 12);
  const offset = (first.getDay() + 6) % 7;
  const start = new Date(year, monthIndex, 1 - offset, 12);
  const weeks: CalendarCell[][] = [];
  for (let w = 0; w < 6; w++) {
    const week: CalendarCell[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + i, 12);
      week.push({ date: toDateStr(d), day: d.getDate(), inMonth: d.getMonth() === monthIndex });
    }
    weeks.push(week);
  }
  return weeks;
}

export function relativeDayLabel(dateStr: string, today: string = todayStr()): string {
  if (dateStr === today) return 'Hoy';
  if (dateStr === addDays(today, -1)) return 'Ayer';
  if (dateStr === addDays(today, 1)) return 'Mañana';
  return formatShortDate(dateStr);
}

export function minutesToHoursLabel(minutes: number): string {
  const h = minutes / 60;
  const txt = Number.isInteger(h) ? String(h) : h.toFixed(1).replace('.', ',');
  return `${txt} ${h === 1 ? 'hora' : 'horas'}`;
}
