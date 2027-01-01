import { db } from '../db/db';
import { isValidDateStr } from '../domain/dates';
import type { CashCategory, CashMovement, CashMovementType } from '../domain/types';
import { assert, newId, nowIso } from './common';

export const MAX_MOVEMENT_CENTS = 100_000_000;

export interface ManualMovementInput {
  type: 'income' | 'expense';
  amountCents: number;
  date: string;
  description: string;
  category?: CashCategory;
  sessionId?: string | null;
  holderPlayerId?: string | null;
  note?: string;
}

const MANUAL_INCOME_CATEGORIES: CashCategory[] = ['ingreso', 'sobrante', 'ajuste', 'otro'];
const MANUAL_EXPENSE_CATEGORIES: CashCategory[] = ['gasto', 'cancha', 'ajuste', 'otro'];

export function defaultCategoryFor(type: CashMovementType): CashCategory {
  return type === 'income' ? 'ingreso' : 'gasto';
}

export function normalizeManualCategory(type: CashMovementType, category?: CashCategory): CashCategory {
  if (!category) return defaultCategoryFor(type);
  if (type === 'income') return MANUAL_INCOME_CATEGORIES.includes(category) ? category : 'ingreso';
  if (type === 'expense') return MANUAL_EXPENSE_CATEGORIES.includes(category) ? category : 'gasto';
  return 'transferencia';
}

function validateManualFields(input: {
  amountCents: number;
  date: string;
  description: string;
}): string {
  assert(
    Number.isInteger(input.amountCents) && input.amountCents > 0 && input.amountCents <= MAX_MOVEMENT_CENTS,
    'Ingresa un monto válido mayor a S/ 0.00.'
  );
  assert(isValidDateStr(input.date), 'La fecha del movimiento no es válida.');
  const desc = input.description.trim();
  assert(desc.length >= 1, 'Escribe una descripción para el movimiento.');
  assert(desc.length <= 120, 'La descripción no puede superar los 120 caracteres.');
  return desc;
}

export async function addManualMovement(input: ManualMovementInput): Promise<CashMovement> {
  const description = validateManualFields(input);
  return db.transaction('rw', db.cashMovements, db.sessions, async () => {
    let sessionId: string | null = null;
    let sessionDate: string | null = null;
    if (input.sessionId) {
      const session = await db.sessions.get(input.sessionId);
      assert(session, 'La sesión seleccionada no existe.');
      sessionId = session.id;
      sessionDate = session.date;
    }
    const movement: CashMovement = {
      id: newId('cash'),
      date: input.date,
      createdAt: nowIso(),
      type: input.type,
      amountCents: input.amountCents,
      description,
      category: normalizeManualCategory(input.type, input.category),
      auto: false,
      sessionId,
      sessionDate,
      holderPlayerId: input.holderPlayerId ?? null,
      note: input.note?.trim() || undefined,
    };
    await db.cashMovements.add(movement);
    return movement;
  });
}

export interface TransferInput {
  date: string;
  amountCents: number;
  fromHolderPlayerId: string | null;
  toHolderPlayerId: string | null;
  description?: string;
  sessionId?: string | null;
  note?: string;
}

/**
 * Registra una transferencia de dinero entre dos responsables.
 * No altera el saldo general de Caja, solo los saldos por responsable.
 */
export async function addTransfer(input: TransferInput): Promise<CashMovement> {
  assert(
    Number.isInteger(input.amountCents) && input.amountCents > 0 && input.amountCents <= MAX_MOVEMENT_CENTS,
    'Ingresa un monto válido mayor a S/ 0.00.'
  );
  assert(isValidDateStr(input.date), 'La fecha de la transferencia no es válida.');
  assert(
    input.fromHolderPlayerId !== input.toHolderPlayerId,
    'El origen y el destino deben ser responsables distintos.'
  );
  return db.transaction('rw', db.cashMovements, db.sessions, async () => {
    let sessionDate: string | null = null;
    if (input.sessionId) {
      const session = await db.sessions.get(input.sessionId);
      assert(session, 'La sesión seleccionada no existe.');
      sessionDate = session.date;
    }
    const movement: CashMovement = {
      id: newId('cash'),
      date: input.date,
      createdAt: nowIso(),
      type: 'transfer',
      amountCents: input.amountCents,
      description: input.description?.trim() || 'Transferencia entre responsables',
      category: 'transferencia',
      auto: false,
      sessionId: input.sessionId ?? null,
      sessionDate,
      holderPlayerId: input.fromHolderPlayerId,
      fromHolderPlayerId: input.fromHolderPlayerId,
      toHolderPlayerId: input.toHolderPlayerId,
      transferGroupId: newId('trf'),
      note: input.note?.trim() || undefined,
    };
    await db.cashMovements.add(movement);
    return movement;
  });
}

export type ManualMovementPatch = Partial<ManualMovementInput>;

export async function updateManualMovement(id: string, patch: ManualMovementPatch): Promise<CashMovement> {
  return db.transaction('rw', db.cashMovements, db.sessions, async () => {
    const existing = await db.cashMovements.get(id);
    assert(existing, 'Movimiento no encontrado.');
    assert(
      !existing.auto,
      'Los movimientos automáticos de sobrante se actualizan desde su sesión y no se editan manualmente.'
    );
    const type = patch.type ?? existing.type;
    const amountCents = patch.amountCents ?? existing.amountCents;
    const date = patch.date ?? existing.date;
    const description = validateManualFields({
      amountCents,
      date,
      description: patch.description ?? existing.description,
    });

    let sessionId: string | null = existing.sessionId ?? null;
    let sessionDate: string | null = existing.sessionDate ?? null;
    if (patch.sessionId !== undefined) {
      if (patch.sessionId) {
        const session = await db.sessions.get(patch.sessionId);
        assert(session, 'La sesión seleccionada no existe.');
        sessionId = session.id;
        sessionDate = session.date;
      } else {
        sessionId = null;
        sessionDate = null;
      }
    }

    const updated: CashMovement = {
      ...existing,
      type: type === 'transfer' ? existing.type : type,
      amountCents,
      date,
      description,
      category: normalizeManualCategory(type, patch.category ?? (type === existing.type ? existing.category : undefined)),
      sessionId,
      sessionDate,
      holderPlayerId: patch.holderPlayerId !== undefined ? patch.holderPlayerId : existing.holderPlayerId,
      note: patch.note !== undefined ? patch.note.trim() || undefined : existing.note,
      updatedAt: nowIso(),
    };
    await db.cashMovements.put(updated);
    return updated;
  });
}

export async function deleteManualMovement(id: string): Promise<void> {
  await db.transaction('rw', db.cashMovements, async () => {
    const existing = await db.cashMovements.get(id);
    assert(existing, 'Movimiento no encontrado.');
    assert(
      !existing.auto,
      'Los movimientos automáticos de sobrante se actualizan desde su sesión y no se eliminan manualmente.'
    );
    await db.cashMovements.delete(id);
  });
}
