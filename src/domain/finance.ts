import { autoDueCents } from './money';
import type { CashMovement, Session, SessionParticipant } from './types';

/** Una jornada es gratuita cuando se marcó explícitamente como cancha gratuita. */
export function isFreeRental(session: Pick<Session, 'rentalMode'>): boolean {
  return session.rentalMode === 'free';
}

/**
 * El costo puede ser 0 porque la cancha es gratuita o porque todavía no se registró
 * el precio. Esto último se advierte en la UI, pero el cálculo de aportes es 0 en ambos casos.
 */
export function rentalCostPending(session: Pick<Session, 'rentalMode' | 'courtCostCents'>): boolean {
  return session.rentalMode !== 'free' && (!session.courtCostCents || session.courtCostCents <= 0);
}

export type PayStatus = 'paid' | 'partial' | 'pending' | 'free' | 'na';

export interface ParticipantFinance {
  playerId: string;
  name: string;
  pays: boolean;
  autoDueCents: number;
  dueCents: number;
  paidCents: number;
  pendingCents: number;
  isOverride: boolean;
  status: PayStatus;
  left: boolean;
}

export interface FinanceSummary {
  responsibleCount: number;
  nonResponsibleCount: number;
  /** Aporte automático por responsable (sin considerar excepciones manuales). */
  autoDueCents: number;
  expectedTotalCents: number;
  collectedCents: number;
  /** recaudado - costo. Positivo = sobrante para caja; negativo = faltante. */
  surplusCents: number;
  faltanteCents: number;
  /** Deuda pendiente de los responsables (suma de saldos individuales positivos). */
  pendingCents: number;
  payableCount: number;
  fullyPaidCount: number;
  partialCount: number;
  unpaidCount: number;
  freeCount: number;
  hasOverrides: boolean;
  costCents: number;
  dueSatisfied: boolean;
  perParticipant: ParticipantFinance[];
}

export function autoDueFor(
  session: Pick<Session, 'courtCostCents' | 'participants' | 'rentalMode'>,
  participant: SessionParticipant
): number {
  if (isFreeRental(session)) return 0;
  if (!participant.pays) return 0;
  const responsibleCount = session.participants.filter((p) => p.pays).length;
  return autoDueCents(session.courtCostCents, responsibleCount);
}

export function dueFor(
  session: Pick<Session, 'courtCostCents' | 'participants' | 'rentalMode'>,
  participant: SessionParticipant
): number {
  if (isFreeRental(session)) return 0;
  if (!participant.pays) return 0;
  if (participant.dueOverrideCents !== null && participant.dueOverrideCents !== undefined) {
    return participant.dueOverrideCents;
  }
  return autoDueFor(session, participant);
}

export function payStatusLabel(status: PayStatus): string {
  switch (status) {
    case 'paid':
      return 'Pagado';
    case 'partial':
      return 'Pago parcial';
    case 'pending':
      return 'Pendiente';
    case 'free':
      return 'Sin costo';
    default:
      return 'No paga';
  }
}

export function payStatusFor(pays: boolean, dueCents: number, paidCents: number): PayStatus {
  if (!pays) return 'na';
  if (dueCents <= 0) return paidCents > 0 ? 'paid' : 'free';
  if (paidCents >= dueCents) return 'paid';
  if (paidCents > 0) return 'partial';
  return 'pending';
}

export function summarizeFinance(
  session: Pick<Session, 'courtCostCents' | 'participants' | 'rentalMode'>
): FinanceSummary {
  const freeRental = isFreeRental(session);
  const responsibleCount = freeRental ? 0 : session.participants.filter((p) => p.pays).length;
  const autoDue = freeRental ? 0 : autoDueCents(session.courtCostCents, Math.max(1, responsibleCount));
  let expectedTotalCents = 0;
  let collectedCents = 0;
  let pendingTotal = 0;
  let payableCount = 0;
  let fullyPaidCount = 0;
  let partialCount = 0;
  let unpaidCount = 0;
  let freeCount = 0;
  let hasOverrides = false;

  const perParticipant: ParticipantFinance[] = session.participants.map((p) => {
    const isOverride = p.pays && p.dueOverrideCents !== null && p.dueOverrideCents !== undefined;
    if (isOverride) hasOverrides = true;
    const auto = p.pays ? autoDue : 0;
    const due = dueFor(session, p);
    const paid = p.pays ? p.paidCents : 0;
    const pending = Math.max(0, due - paid);
    const status = payStatusFor(p.pays, due, paid);
    expectedTotalCents += due;
    collectedCents += paid;
    if (p.pays && due > 0) {
      payableCount += 1;
      pendingTotal += Math.max(0, due - paid);
      if (status === 'paid') fullyPaidCount += 1;
      else if (status === 'partial') partialCount += 1;
      else unpaidCount += 1;
    } else if (p.pays && due <= 0 && paid === 0) {
      freeCount += 1;
    }
    return {
      playerId: p.playerId,
      name: p.name,
      pays: p.pays,
      autoDueCents: auto,
      dueCents: due,
      paidCents: paid,
      pendingCents: pending,
      isOverride,
      status,
      left: Boolean(p.leftAt),
    };
  });

  const costCents = session.courtCostCents;
  // En canchas gratuitas no existe sobrante de alquiler: el dinero voluntario se
  // registra como movimiento manual de Caja, nunca como sobrante automático.
  const surplusCents = freeRental ? 0 : collectedCents - costCents;
  const faltanteCents = freeRental ? 0 : Math.max(0, costCents - collectedCents);

  return {
    responsibleCount,
    nonResponsibleCount: session.participants.length - responsibleCount,
    autoDueCents: autoDue,
    expectedTotalCents,
    collectedCents,
    surplusCents,
    faltanteCents,
    pendingCents: pendingTotal,
    payableCount,
    fullyPaidCount,
    partialCount,
    unpaidCount,
    freeCount,
    hasOverrides,
    costCents,
    dueSatisfied: pendingTotal === 0,
    perParticipant,
  };
}

export interface CashLedgerRow {
  movement: CashMovement;
  balanceAfterCents: number;
}

/** Ordena cronológicamente y calcula el saldo después de cada movimiento. */
export function buildCashLedger(movements: CashMovement[]): {
  rows: CashLedgerRow[];
  incomeCents: number;
  expenseCents: number;
  balanceCents: number;
} {
  const sorted = [...movements].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  let balance = 0;
  let income = 0;
  let expense = 0;
  const rows: CashLedgerRow[] = [];
  for (const m of sorted) {
    if (m.type === 'income') {
      balance += m.amountCents;
      income += m.amountCents;
    } else if (m.type === 'expense') {
      balance -= m.amountCents;
      expense += m.amountCents;
    }
    // Las transferencias entre responsables no cambian el saldo general de Caja.
    rows.push({ movement: m, balanceAfterCents: balance });
  }
  return { rows, incomeCents: income, expenseCents: expense, balanceCents: balance };
}

export interface HolderBalance {
  holderId: string | null;
  balanceCents: number;
  incomeCents: number;
  expenseCents: number;
}

/**
 * Saldo de dinero en poder de cada responsable.
 * - income/expense se atribuyen a su holderPlayerId.
 * - transfer mueve el monto del titular origen al destino.
 * Los movimientos sin titular se agrupan bajo null (Caja general sin asignar).
 */
export function buildHolderBalances(movements: CashMovement[]): HolderBalance[] {
  const map = new Map<string | null, HolderBalance>();
  const ensure = (id: string | null): HolderBalance => {
    let h = map.get(id);
    if (!h) {
      h = { holderId: id, balanceCents: 0, incomeCents: 0, expenseCents: 0 };
      map.set(id, h);
    }
    return h;
  };
  for (const m of movements) {
    if (m.type === 'transfer') {
      const from = ensure(m.fromHolderPlayerId ?? m.holderPlayerId ?? null);
      const to = ensure(m.toHolderPlayerId ?? null);
      from.balanceCents -= m.amountCents;
      to.balanceCents += m.amountCents;
      continue;
    }
    const h = ensure(m.holderPlayerId ?? null);
    if (m.type === 'income') {
      h.balanceCents += m.amountCents;
      h.incomeCents += m.amountCents;
    } else {
      h.balanceCents -= m.amountCents;
      h.expenseCents += m.amountCents;
    }
  }
  return [...map.values()].sort((a, b) => {
    if (a.holderId === null) return 1;
    if (b.holderId === null) return -1;
    return b.balanceCents - a.balanceCents;
  });
}
