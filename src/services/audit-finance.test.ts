import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/db';
import { buildHolderBalances, buildCashLedger, summarizeFinance } from '../domain/finance';
import { addManualMovement, addTransfer } from './cashService';
import {
  addExistingParticipants,
  setParticipantLeft,
  setParticipantPaid,
} from './participantService';
import { createPlayer } from './playerService';
import { createSession, updateSessionInfo } from './sessionService';
import { resetAllData } from './backupService';

beforeEach(async () => {
  await resetAllData();
});

describe('Auditoría financiera', () => {
  it('pagos parciales y excedentes: el sobrante es un único movimiento y cuadra', async () => {
    const p1 = await createPlayer('P1');
    const p2 = await createPlayer('P2');
    // S/ 10.00 entre 2 → S/ 5.00 exactos por persona.
    const s = await createSession({ date: '2026-12-31', durationMinutes: 120, courtCostCents: 1000 });
    await addExistingParticipants(s.id, [p1.id, p2.id]);

    await setParticipantPaid(s.id, p1.id, 300); // parcial
    await setParticipantPaid(s.id, p2.id, 700); // excedente
    let fin = summarizeFinance((await db.sessions.get(s.id))!);
    expect(fin.collectedCents).toBe(1000);
    expect(fin.surplusCents).toBe(0); // lo que sobra en uno falta en el otro

    // Ahora ambos pagan de más: 600 + 600 = 1200 vs costo 1000 → sobrante 200.
    await setParticipantPaid(s.id, p1.id, 600);
    await setParticipantPaid(s.id, p2.id, 600);
    const fresh = await db.sessions.get(s.id);
    fin = summarizeFinance(fresh!);
    expect(fin.collectedCents).toBe(1200);
    expect(fin.surplusCents).toBe(200);

    const surplus = await db.cashMovements.where('sourceKey').equals(`surplus:${s.id}`).toArray();
    expect(surplus).toHaveLength(1); // nunca se duplica
    expect(surplus[0].amountCents).toBe(200);

    // Si se corrige un pago hacia abajo y desaparece el sobrante, el movimiento se elimina.
    await setParticipantPaid(s.id, p2.id, 400); // 600+400=1000
    const after = await db.cashMovements.where('sourceKey').equals(`surplus:${s.id}`).count();
    expect(after).toBe(0);
  });

  it('el cambio de responsable de recaudación mueve el titular del sobrante', async () => {
    const p1 = await createPlayer('Ana Cobros');
    const p2 = await createPlayer('Bruno Pagos');
    const s = await createSession({ date: '2026-12-30', durationMinutes: 120, courtCostCents: 1000 });
    await addExistingParticipants(s.id, [p1.id, p2.id]);
    await setParticipantPaid(s.id, p1.id, 600);
    await setParticipantPaid(s.id, p2.id, 600); // sobrante 200

    await updateSessionInfo(s.id, { collectorPlayerId: p1.id });
    let surplus = (await db.cashMovements.where('sourceKey').equals(`surplus:${s.id}`).first())!;
    expect(surplus.holderPlayerId).toBe(p1.id);

    // Cambiar el responsable del sobrante explícitamente.
    await updateSessionInfo(s.id, { surplusOwnerPlayerId: p2.id });
    surplus = (await db.cashMovements.where('sourceKey').equals(`surplus:${s.id}`).first())!;
    expect(surplus.holderPlayerId).toBe(p2.id);
  });

  it('transferencias: conservan el saldo general y la suma de saldos por responsable cuadra', async () => {
    const a = await createPlayer('Ana Caja');
    const b = await createPlayer('Beto Caja');
    await addManualMovement({ type: 'income', amountCents: 1000, date: '2026-12-29', description: 'Cobro', holderPlayerId: a.id });
    await addManualMovement({ type: 'expense', amountCents: 200, date: '2026-12-29', description: 'Gasto', holderPlayerId: a.id });
    await addTransfer({ date: '2026-12-29', amountCents: 300, fromHolderPlayerId: a.id, toHolderPlayerId: b.id });

    const all = await db.cashMovements.toArray();
    const ledger = buildCashLedger(all);
    expect(ledger.balanceCents).toBe(800); // 1000 - 200 (la transferencia no toca el general)

    const holders = buildHolderBalances(all);
    const byId = new Map(holders.map((h) => [h.holderId, h.balanceCents]));
    expect(byId.get(a.id)).toBe(500); // 1000 - 200 - 300
    expect(byId.get(b.id)).toBe(300); // +300
    const sumHolders = holders.reduce((acc, h) => acc + h.balanceCents, 0);
    expect(sumHolders).toBe(ledger.balanceCents); // siempre cuadra
  });

  it('jornada gratuita: pagos voluntarios no generan sobrante automático', async () => {
    const p1 = await createPlayer('Free 1');
    const s = await createSession({
      date: '2026-12-28',
      durationMinutes: 120,
      courtCostCents: 0,
      rentalMode: 'free',
    });
    await addExistingParticipants(s.id, [p1.id]);
    await setParticipantPaid(s.id, p1.id, 999); // dinero voluntario registrado como pago
    const fin = summarizeFinance((await db.sessions.get(s.id))!);
    expect(fin.surplusCents).toBe(0);
    expect(fin.responsibleCount).toBe(0);
    expect(await db.cashMovements.where('sourceKey').equals(`surplus:${s.id}`).count()).toBe(0);

    // El ingreso voluntario real se registra como movimiento manual.
    await addManualMovement({ type: 'income', amountCents: 999, date: '2026-12-28', description: 'Aporte voluntario' });
    expect(await db.cashMovements.count()).toBe(1);
  });

  it('el retiro de un jugador NO redistribuye el alquiler entre los restantes', async () => {
    const ps: { id: string }[] = [];
    for (let i = 1; i <= 3; i++) ps.push(await createPlayer(`Retiro ${i}`));
    const s = await createSession({ date: '2026-12-27', durationMinutes: 120, courtCostCents: 3000 });
    await addExistingParticipants(s.id, ps.map((p) => p.id));

    const before = summarizeFinance((await db.sessions.get(s.id))!);
    expect(before.autoDueCents).toBe(1000);

    await setParticipantLeft(s.id, ps[0].id, true);
    const after = summarizeFinance((await db.sessions.get(s.id))!);
    // Los tres siguen siendo responsables (retiro = asistencia, no pago).
    expect(after.responsibleCount).toBe(3);
    for (const pf of after.perParticipant) expect(pf.autoDueCents).toBe(1000);
    const retired = after.perParticipant.find((x) => x.playerId === ps[0].id)!;
    expect(retired.left).toBe(true);
  });
});
