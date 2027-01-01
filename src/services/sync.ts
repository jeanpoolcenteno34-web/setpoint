import { formatShortDate } from '../domain/dates';
import { summarizeFinance } from '../domain/finance';
import type { CashMovement, Session } from '../domain/types';
import { db } from '../db/db';
import { newId, nowIso } from './common';

export function surplusSourceKey(sessionId: string): string {
  return `surplus:${sessionId}`;
}

/**
 * Mantiene sincronizado el movimiento de caja "Sobrante de sesión".
 * - Si hay sobrante (> 0): crea o actualiza UN solo movimiento (nunca duplica).
 * - Si no hay sobrante (0, faltante o cancha gratuita): elimina el movimiento automático si existía.
 * Debe llamarse dentro de una transacción que incluya db.cashMovements.
 */
export async function syncSessionSurplus(session: Session): Promise<void> {
  const finance = summarizeFinance(session);
  const surplus = finance.surplusCents;
  const key = surplusSourceKey(session.id);
  const existing = await db.cashMovements.where('sourceKey').equals(key).first();
  const holderId = session.surplusOwnerPlayerId ?? session.collectorPlayerId ?? null;

  if (surplus > 0) {
    const description = `Sobrante de la sesión del ${formatShortDate(session.date)}`;
    if (existing) {
      const needsUpdate =
        existing.amountCents !== surplus ||
        existing.date !== session.date ||
        existing.description !== description ||
        existing.sessionDate !== session.date ||
        (existing.holderPlayerId ?? null) !== holderId;
      if (needsUpdate) {
        await db.cashMovements.update(existing.id, {
          amountCents: surplus,
          date: session.date,
          description,
          sessionDate: session.date,
          holderPlayerId: holderId,
          updatedAt: nowIso(),
        });
      }
    } else {
      const movement: CashMovement = {
        id: newId('cash'),
        date: session.date,
        createdAt: nowIso(),
        type: 'income',
        amountCents: surplus,
        description,
        category: 'sobrante',
        auto: true,
        sourceKey: key,
        sessionId: session.id,
        sessionDate: session.date,
        holderPlayerId: holderId,
      };
      await db.cashMovements.add(movement);
    }
  } else if (existing) {
    await db.cashMovements.delete(existing.id);
  }
}
