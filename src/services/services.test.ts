import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/db';
import { buildCashLedger, buildHolderBalances, summarizeFinance } from '../domain/finance';
import type { Player } from '../domain/types';
import { computeStats } from '../domain/stats';
import { exportBackupJson, importBackup, resetAllData, validateBackup } from './backupService';
import { addManualMovement, addTransfer, deleteManualMovement, updateManualMovement } from './cashService';
import { addSet, createMatch, deleteMatch, deleteSet, makeSubstitution, saveSetOutcome, saveSetResult, updateLineup, updateMatchInfo } from './matchService';
import { addExistingParticipants, addNewPlayerToSession, removeParticipant, setAttendance, setDueOverride, setParticipantLeft, setParticipantPaid, setParticipantPays } from './participantService';
import { checkPlayerName, createPlayer, updatePlayerName } from './playerService';
import { createSession, deleteSession, finishSession, reopenSession, updateSessionInfo } from './sessionService';
import { disablePin, setPin, updateSettings, verifyPin } from './settingsService';
import { createTeam, deleteTeam, saveGeneratedTeams, updateTeam } from './teamService';
import { createVenue } from './venueService';

async function getSession(id: string) {
  const s = await db.sessions.get(id);
  if (!s) throw new Error('sesión no encontrada en test');
  return s;
}

async function allMovements() {
  return db.cashMovements.toArray();
}

beforeEach(async () => {
  await resetAllData();
});

describe('jugadores: prevención de duplicados', () => {
  it('bloquea duplicado exacto normalizado y advierte nombre parecido', async () => {
    const juan = await createPlayer('Juan Pérez');
    await expect(createPlayer('  juan   perez ')).rejects.toThrow(/Ya existe/);
    await expect(createPlayer('Juan Peres')).rejects.toThrow(/parece/);
    const check = await checkPlayerName('juan perez');
    expect(check.exact?.id).toBe(juan.id);
    const similar = await createPlayer('Juan Peres', { allowSimilar: true });
    expect(similar.id).not.toBe(juan.id);
    await expect(updatePlayerName(similar.id, 'JUAN PEREZ')).rejects.toThrow(/Ya existe/);
  });
});

describe('sesión, aportes y caja', () => {
  it('flujo completo: 17 responsables, S/60, S/3.60 c/u, sobrante S/1.20 y sin duplicar caja', async () => {
    const players: Player[] = [];
    for (let i = 1; i <= 17; i++) players.push(await createPlayer(`Jugador ${i}`));
    const session = await createSession({ date: '2026-12-28', durationMinutes: 120, courtCostCents: 6000 });
    await addExistingParticipants(session.id, players.map((p) => p.id));

    let s = await getSession(session.id);
    let fin = summarizeFinance(s);
    expect(fin.responsibleCount).toBe(17);
    expect(fin.autoDueCents).toBe(360);
    expect(fin.expectedTotalCents).toBe(6120);

    for (const p of players) {
      await setParticipantPaid(session.id, p.id, 360);
    }
    s = await getSession(session.id);
    fin = summarizeFinance(s);
    expect(fin.collectedCents).toBe(6120);
    expect(fin.surplusCents).toBe(120);
    expect(fin.fullyPaidCount).toBe(17);

    let movements = await allMovements();
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({ auto: true, type: 'income', amountCents: 120, sessionId: session.id, sourceKey: `surplus:${session.id}` });

    // Editar el costo recalcula el aporte automático y actualiza el MISMO movimiento de caja.
    await updateSessionInfo(session.id, { courtCostCents: 5800 });
    s = await getSession(session.id);
    fin = summarizeFinance(s);
    expect(fin.autoDueCents).toBe(350); // 5800/17 = 341.17 cts -> 350
    expect(fin.collectedCents).toBe(6120); // los pagos ya registrados no se tocan
    expect(fin.surplusCents).toBe(320);
    movements = await allMovements();
    expect(movements).toHaveLength(1);
    expect(movements[0].amountCents).toBe(320);
    expect(s.incidents.some((i) => i.type === 'session_updated' && i.description.includes('precio de la cancha'))).toBe(true);

    // Bajar un pago genera faltante: el movimiento automático desaparece.
    await setParticipantPaid(session.id, players[0].id, 0);
    s = await getSession(session.id);
    fin = summarizeFinance(s);
    expect(fin.collectedCents).toBe(5760);
    expect(fin.surplusCents).toBe(-40);
    expect(fin.faltanteCents).toBe(40);
    expect(await allMovements()).toHaveLength(0);

    // Volver a pagar crea un solo movimiento (no duplica).
    await setParticipantPaid(session.id, players[0].id, 360);
    expect(await allMovements()).toHaveLength(1);
    expect((await allMovements())[0].amountCents).toBe(320); // 6120 - 5800

    // Quitar a alguien de responsables elimina su pago y recalcula.
    await setParticipantPays(session.id, players[1].id, false);
    s = await getSession(session.id);
    fin = summarizeFinance(s);
    expect(fin.responsibleCount).toBe(16);
    expect(fin.autoDueCents).toBe(370); // 5800/16 = 362.5 -> 370
    expect(fin.collectedCents).toBe(5760); // los 16 responsables restantes pagaron 360
    expect(s.participants.find((p) => p.playerId === players[1].id)!.paidCents).toBe(0);
    expect(s.incidents.some((i) => i.type === 'responsibility_changed')).toBe(true);

    // Aporte manual (0 por invitación) y restauración.
    await setDueOverride(session.id, players[2].id, 0, 'Invitado');
    s = await getSession(session.id);
    fin = summarizeFinance(s);
    expect(fin.hasOverrides).toBe(true);
    expect(fin.perParticipant.find((p) => p.playerId === players[2].id)!.dueCents).toBe(0);
    expect(fin.expectedTotalCents).toBe(15 * 370 + 0 - 370 + 370); // el override de p3 es 0; los demás 16 responsables? 16 responsables, uno con 0 => 15*370
    expect(fin.expectedTotalCents).toBe(15 * 370);
    expect(s.incidents.some((i) => i.type === 'contribution_changed')).toBe(true);

    // La caja siempre tiene como máximo un movimiento automático por sesión.
    movements = await allMovements();
    expect(movements.filter((m) => m.sourceKey === `surplus:${session.id}`).length).toBeLessThanOrEqual(1);
  });

  it('permite varias jornadas por día pero solo una sesión activa; configuración congelada', async () => {
    const a = await createSession({ date: '2026-12-29', durationMinutes: 60, courtCostCents: 3000 });
    // Ahora se permiten varias jornadas en la misma fecha (distinto lugar/horario).
    const a2 = await createSession({ date: '2026-12-29', durationMinutes: 60, courtCostCents: 0, rentalMode: 'free' });
    expect(a2.id).not.toBe(a.id);
    expect((await getSession(a.id)).status).toBe('finished');
    await updateSettings({ pointsWin: 5 });
    const b = await createSession({ date: '2026-12-30', durationMinutes: 120, courtCostCents: 6000 });
    expect((await getSession(a2.id)).status).toBe('finished');
    const aAfter = await getSession(a.id);
    expect(aAfter.status).toBe('finished');
    expect(b.pointsWin).toBe(5);
    expect(aAfter.pointsWin).toBe(3);
    expect(await db.sessions.where('status').equals('active').toArray()).toHaveLength(1);
    await finishSession(b.id);
    await reopenSession(a.id);
    expect((await getSession(a.id)).status).toBe('active');
    expect((await getSession(b.id)).status).toBe('finished');
    await deleteSession(a.id);
    expect(await db.sessions.get(a.id)).toBeUndefined();
  });

  it('corrige precio y registra incidencias; elimina sesión y su movimiento automático', async () => {
    const p = await createPlayer('Ana');
    const s = await createSession({ date: '2026-12-31', durationMinutes: 120, courtCostCents: 6000 });
    await addExistingParticipants(s.id, [p.id]);
    await setParticipantPaid(s.id, p.id, 6000);
    // aporte 6000 = costo 6000 => sobrante 0: no debe existir movimiento automático
    expect(await allMovements()).toHaveLength(0);
    await updateSessionInfo(s.id, { courtCostCents: 5000 });
    expect((await allMovements())[0].amountCents).toBe(1000);
    await deleteSession(s.id);
    expect(await allMovements()).toHaveLength(0);
  });
});

describe('equipos, partidos, sets, sustituciones y estadísticas', () => {
  async function setup() {
    const ps = [];
    for (let i = 1; i <= 7; i++) ps.push(await createPlayer(`Jugador ${i}`));
    const s = await createSession({ date: '2026-12-31', durationMinutes: 120, courtCostCents: 6000 });
    await addExistingParticipants(s.id, ps.map((p) => p.id));
    await setParticipantPays(s.id, ps[6].id, false); // J7 no paga cancha
    const teamA = await createTeam(s.id, { name: 'Equipo A', playerIds: [ps[0].id, ps[1].id, ps[2].id] });
    const teamB = await createTeam(s.id, { name: 'Equipo B', playerIds: [ps[3].id, ps[4].id, ps[5].id] });
    return { ps, s, teamA, teamB };
  }

  it('resultados, estadísticas por set, sustitución con impacto en alquiler y corrección', async () => {
    const { ps, s, teamA, teamB } = await setup();
    const match = await createMatch(s.id, {
      name: 'Partido 1',
      scheduledAt: new Date('2026-12-31T21:00:00').toISOString(),
      teamAId: teamA.id,
      teamBId: teamB.id,
      setsCount: 2,
    });
    expect(match.sets).toHaveLength(2);

    await saveSetResult(s.id, match.id, match.sets[0].id, 25, 20);
    // Cambio en el set 2: sale J1 (paga) entra J7 (no paga)
    const subResult = await makeSubstitution(s.id, {
      matchId: match.id,
      setId: match.sets[1].id,
      side: 'A',
      playerOutId: ps[0].id,
      playerInId: ps[6].id,
      note: 'cansado',
      applyToPending: true,
    });
    expect(subResult.rentalImpact).toBe(true);
    expect(subResult.appliedToPendingCount).toBe(0);

    let session = await getSession(s.id);
    expect(session.incidents.some((i) => i.type === 'substitution')).toBe(true);
    expect(session.incidents.some((i) => i.type === 'rental_impact')).toBe(true);
    const m1 = session.matches[0];
    expect(m1.sets[1].lineupA).toContain(ps[6].id);
    expect(m1.sets[1].lineupA).not.toContain(ps[0].id);
    expect(m1.sets[1].substitutions).toHaveLength(1);
    // el cambio no modifica automáticamente los responsables del alquiler
    expect(session.participants.find((p) => p.playerId === ps[6].id)!.pays).toBe(false);
    expect(session.participants.find((p) => p.playerId === ps[0].id)!.pays).toBe(true);

    await saveSetResult(s.id, match.id, match.sets[1].id, 18, 25);
    session = await getSession(s.id);
    let stats = computeStats([session]);
    // J1 solo jugó el set 1 (ganado): 1 set ganado, 0 perdido, empate de partido
    expect(stats.get(ps[0].id)).toMatchObject({ setsWon: 1, setsLost: 0, setsPlayed: 1, matchesPlayed: 1, draws: 1, wins: 0, losses: 0, points: 1 });
    // J7 solo jugó el set 2 (perdido)
    expect(stats.get(ps[6].id)).toMatchObject({ setsWon: 0, setsLost: 1, setsPlayed: 1, matchesPlayed: 1, draws: 1, points: 1 });
    // J2 jugó ambos (1 ganado, 1 perdido)
    expect(stats.get(ps[1].id)).toMatchObject({ setsWon: 1, setsLost: 1, setsPlayed: 2, matchesPlayed: 1, draws: 1 });
    // J4 (equipo B): perdió set 1, ganó set 2
    expect(stats.get(ps[3].id)).toMatchObject({ setsWon: 1, setsLost: 1, draws: 1 });

    // Corregir el set 2 a 25-20: ahora A gana el partido 2-0
    await saveSetResult(s.id, match.id, match.sets[1].id, 25, 20);
    session = await getSession(s.id);
    expect(session.incidents.some((i) => i.type === 'set_result_corrected')).toBe(true);
    stats = computeStats([session]);
    expect(stats.get(ps[0].id)).toMatchObject({ wins: 1, draws: 0, losses: 0, setsWon: 1, setsLost: 0, points: 3 });
    expect(stats.get(ps[6].id)).toMatchObject({ wins: 1, setsWon: 1, setsLost: 0, points: 3 });
    expect(stats.get(ps[3].id)).toMatchObject({ wins: 0, losses: 1, setsWon: 0, setsLost: 2, points: 0 });

    // No se puede quitar del equipo a alguien que participa en el partido
    await expect(deleteTeam(s.id, teamA.id)).rejects.toThrow(/participa en/);
    await expect(removeParticipant(s.id, ps[0].id)).rejects.toThrow(/alineaciones|equipo/);
    // Alineación inválida: jugador del otro equipo
    await expect(updateLineup(s.id, match.id, match.sets[1].id, 'A', [ps[3].id])).rejects.toThrow(/ambos equipos/);

    // No se puede reducir la cantidad de sets si un set tiene resultado
    await expect(updateMatchInfo(s.id, match.id, { setsCount: 1 })).rejects.toThrow(/ya tiene resultado/);

    // Agregar un set pendiente y luego eliminarlo
    await addSet(s.id, match.id);
    session = await getSession(s.id);
    expect(session.matches[0].sets).toHaveLength(3);
    const thirdId = session.matches[0].sets[2].id;
    await deleteSet(s.id, match.id, thirdId);
    session = await getSession(s.id);
    expect(session.matches[0].sets).toHaveLength(2);

    // Eliminar el set 2 con resultado recalcula las estadísticas
    await deleteSet(s.id, match.id, session.matches[0].sets[1].id);
    session = await getSession(s.id);
    expect(session.matches[0].sets).toHaveLength(1);
    stats = computeStats([session]);
    expect(stats.get(ps[0].id)).toMatchObject({ wins: 1, setsWon: 1, setsLost: 0 });
    // J7 sigue como participante de la sesión, pero ya no registra partidos ni sets
    expect(stats.get(ps[6].id)).toMatchObject({ matchesPlayed: 0, setsPlayed: 0, setsWon: 0, setsLost: 0 });
  });

  it('el cambio se replica en sets posteriores pendientes y no en los jugados', async () => {
    const { ps, s, teamA, teamB } = await setup();
    const match = await createMatch(s.id, {
      name: 'Partido 2',
      scheduledAt: new Date().toISOString(),
      teamAId: teamA.id,
      teamBId: teamB.id,
      setsCount: 3,
    });
    await saveSetResult(s.id, match.id, match.sets[0].id, 25, 10);
    const r = await makeSubstitution(s.id, {
      matchId: match.id,
      setId: match.sets[1].id,
      side: 'B',
      playerOutId: ps[3].id,
      playerInId: ps[6].id,
      applyToPending: true,
    });
    expect(r.appliedToPendingCount).toBe(1);
    const session = await getSession(s.id);
    const sets = session.matches[0].sets;
    expect(sets[0].lineupB).toContain(ps[3].id); // set jugado no cambia
    expect(sets[0].lineupB).not.toContain(ps[6].id);
    expect(sets[1].lineupB).toContain(ps[6].id);
    expect(sets[2].lineupB).toContain(ps[6].id);
    expect(sets[2].substitutions).toHaveLength(0);
    // J7 no estaba en el equipo B pero ahora está en los sets 2 y 3
    await saveSetResult(s.id, match.id, sets[2].id, 12, 25);
    const stats = computeStats([await getSession(s.id)]);
    expect(stats.get(ps[6].id)).toMatchObject({ setsWon: 1, setsLost: 0, matchesPlayed: 1 });
  });

  it('validaciones de cambio y retiro/reingreso', async () => {
    const { ps, s, teamA, teamB } = await setup();
    const match = await createMatch(s.id, {
      name: 'Partido 3',
      scheduledAt: new Date().toISOString(),
      teamAId: teamA.id,
      teamBId: teamB.id,
      setsCount: 2,
    });
    const set1 = match.sets[0];
    // jugador que entra no pertenece a la sesión
    await expect(
      makeSubstitution(s.id, { matchId: match.id, setId: set1.id, side: 'A', playerOutId: ps[0].id, playerInId: 'inexistente', applyToPending: false })
    ).rejects.toThrow(/no está en la lista de participantes/);
    // jugador que sale no está en la alineación
    await expect(
      makeSubstitution(s.id, { matchId: match.id, setId: set1.id, side: 'A', playerOutId: ps[3].id, playerInId: ps[6].id, applyToPending: false })
    ).rejects.toThrow(/no está en la alineación/);

    // Retiro y reingreso
    await setParticipantLeft(s.id, ps[6].id, true);
    let session = await getSession(s.id);
    expect(session.participants.find((p) => p.playerId === ps[6].id)!.leftAt).toBeTruthy();
    // Si entra como cambio, se registra su reingreso
    await makeSubstitution(s.id, { matchId: match.id, setId: set1.id, side: 'A', playerOutId: ps[0].id, playerInId: ps[6].id, applyToPending: false });
    session = await getSession(s.id);
    expect(session.participants.find((p) => p.playerId === ps[6].id)!.leftAt).toBeFalsy();
    expect(session.incidents.some((i) => i.type === 'participant_returned')).toBe(true);
  });

  it('nuevo jugador desde la sesión, equipos generados y edición de plantilla', async () => {
    const { s } = await setup();
    const created = await addNewPlayerToSession(s.id, '  Nuevo   Jugador ');
    expect(created.player.name).toBe('NUEVO JUGADOR');
    await expect(addNewPlayerToSession(s.id, 'nuevo jugador')).rejects.toThrow(/Ya existe/);
    const { player } = await addNewPlayerToSession(s.id, 'Nuevo Jugadr', { allowSimilar: true });
    expect(player.id).not.toBe(created.player.id);

    const session = await getSession(s.id);
    const ids = session.participants.slice(0, 4).map((p) => p.playerId);
    const saved = await saveGeneratedTeams(s.id, [
      { name: 'Equipo A', colorIndex: 0, playerIds: ids.slice(0, 2) },
      { name: 'Equipo B', colorIndex: 1, playerIds: ids.slice(2, 4) },
    ]);
    expect(saved).toHaveLength(2);
    const after = await getSession(s.id);
    // los equipos anteriores no usados en partidos se reemplazaron
    expect(after.teams.map((t) => t.name).sort()).toEqual(['EQUIPO A', 'EQUIPO B']);
    expect(after.incidents.some((i) => i.type === 'teams_generated')).toBe(true);

    // Editar plantilla actualizando sets pendientes de un partido
    const teamA = after.teams[0];
    const teamB = after.teams[1];
    const match = await createMatch(s.id, { name: 'Partido 4', scheduledAt: new Date().toISOString(), teamAId: teamA.id, teamBId: teamB.id, setsCount: 2 });
    const fifth = after.participants[4].playerId;
    await updateTeam(
      s.id,
      teamA.id,
      { name: 'Las Panteras', playerIds: [teamA.playerIds[0], fifth] },
      { updatePendingLineups: true }
    );
    const updated = await getSession(s.id);
    expect(updated.teams.find((t) => t.id === teamA.id)!.name).toBe('LAS PANTERAS');
    expect(updated.matches.find((m) => m.id === match.id)!.sets[0].lineupA).toEqual([teamA.playerIds[0], fifth]);
    expect(updated.incidents.some((i) => i.type === 'team_updated')).toBe(true);

    // Eliminar partido registra incidencia
    await deleteMatch(s.id, match.id);
    expect((await getSession(s.id)).matches).toHaveLength(0);
  });
});

describe('caja manual y configuraciones', () => {
  it('movimientos manuales: crear, editar, eliminar y saldo corrido', async () => {
    const income = await addManualMovement({ type: 'income', amountCents: 500, date: '2026-12-01', description: 'Multa' });
    const expense = await addManualMovement({ type: 'expense', amountCents: 200, date: '2026-12-02', description: 'Balón' });
    const ledger = buildCashLedger(await allMovements());
    expect(ledger.balanceCents).toBe(300);
    expect(ledger.rows.map((r) => r.balanceAfterCents)).toEqual([500, 300]);

    await updateManualMovement(expense.id, { amountCents: 350, description: 'Balón y red' });
    expect(buildCashLedger(await allMovements()).balanceCents).toBe(150);

    await expect(deleteManualMovement(income.id)).resolves.toBeUndefined();
    expect(await db.cashMovements.get(income.id)).toBeUndefined();

    // Un movimiento automático no se edita ni elimina a mano
    const p = await createPlayer('Luis');
    const s = await createSession({ date: '2026-12-31', durationMinutes: 60, courtCostCents: 1000 });
    await addExistingParticipants(s.id, [p.id]);
    await setParticipantPaid(s.id, p.id, 1500);
    const auto = (await allMovements()).find((m) => m.auto)!;
    expect(auto.amountCents).toBe(500);
    await expect(updateManualMovement(auto.id, { amountCents: 1 })).rejects.toThrow(/automáticos/);
    await expect(deleteManualMovement(auto.id)).rejects.toThrow(/automáticos/);
  });

  it('PIN: activar, verificar, cambiar y desactivar', async () => {
    expect(await verifyPin('1234')).toBe(true);
    await setPin('1234');
    expect(await verifyPin('1234')).toBe(true);
    expect(await verifyPin('0000')).toBe(false);
    await expect(setPin('5678')).rejects.toThrow(/PIN actual/);
    await setPin('5678', '1234');
    expect(await verifyPin('1234')).toBe(false);
    expect(await verifyPin('5678')).toBe(true);
    await expect(disablePin('0000')).rejects.toThrow(/no es correcto/);
    await disablePin('5678');
    expect(await verifyPin('cualquiera')).toBe(true);
  });
});

describe('copias de seguridad', () => {
  it('exporta e importa todos los datos; valida archivos inválidos', async () => {
    const p = await createPlayer('Ana');
    const s = await createSession({ date: '2026-12-31', durationMinutes: 120, courtCostCents: 6000 });
    await addExistingParticipants(s.id, [p.id]);
    await setParticipantPaid(s.id, p.id, 6000);
    await updateSessionInfo(s.id, { courtCostCents: 5000 });
    const json = await exportBackupJson();
    const backup = JSON.parse(json);
    expect(backup.app).toBe('setpoint');
    expect(backup.sessions).toHaveLength(1);
    expect(backup.cashMovements).toHaveLength(1);
    // El PIN nunca se exporta: ni el hash ni la sal, ni siquiera como null.
    expect(json).not.toMatch(/pinHash|pinSalt/);
    expect(backup.settings.pinHash).toBeUndefined();
    expect(backup.settings.pinSalt).toBeUndefined();

    await resetAllData();
    expect(await db.players.count()).toBe(0);
    expect(await db.sessions.count()).toBe(0);

    const result = await importBackup(backup);
    expect(result).toEqual({ players: 1, venues: 0, sessions: 1, movements: 1 });
    const restored = await getSession(s.id);
    expect(restored.courtCostCents).toBe(5000);
    expect(restored.incidents.length).toBeGreaterThan(2);
    expect(buildCashLedger(await allMovements()).balanceCents).toBe(1000);

    expect(() => validateBackup({ hola: 1 })).toThrow(/no pertenece a SetPoint/);
    expect(() => validateBackup({ ...backup, app: 'setpoint', sessions: [{ id: 'x' }] })).toThrow(/no es válida/);
    await expect(importBackup('texto')).rejects.toThrow();
    // El estado actual no se altera si la importación falla
    expect(await db.sessions.count()).toBe(1);
  });
});

describe('v2: lugares, jornadas gratuitas, asistencia, sets por ganador y transferencias', () => {
  it('permite varias jornadas el mismo día con lugar y horario', async () => {
    const venue = await createVenue({ name: 'Fonavi', pricingMode: 'free' });
    const a = await createSession({
      date: '2026-12-31',
      durationMinutes: 120,
      courtCostCents: 0,
      rentalMode: 'free',
      venueId: venue.id,
      venueName: venue.name,
      startTime: '09:00',
      endTime: '11:00',
    });
    const b = await createSession({
      date: '2026-12-31',
      durationMinutes: 60,
      courtCostCents: 3000,
      venueName: 'San Luisito',
      startTime: '18:00',
    });
    expect(a.id).not.toBe(b.id);
    const sameDay = await db.sessions.where('date').equals('2026-12-31').toArray();
    expect(sameDay).toHaveLength(2);
    // Solo la última queda activa.
    expect((await getSession(a.id)).status).toBe('finished');
    expect((await getSession(b.id)).status).toBe('active');
  });

  it('en una cancha gratuita no genera sobrante automático aunque registren dinero', async () => {
    const p1 = await createPlayer('Pedro Free');
    const p2 = await createPlayer('Luis Free');
    const s = await createSession({ date: '2026-11-20', durationMinutes: 120, courtCostCents: 0, rentalMode: 'free' });
    await addExistingParticipants(s.id, [p1.id, p2.id]);
    await setParticipantPaid(s.id, p1.id, 500);
    await setParticipantPaid(s.id, p2.id, 500);
    const fresh = await getSession(s.id);
    const fin = summarizeFinance(fresh);
    expect(fin.surplusCents).toBe(0);
    expect(fin.responsibleCount).toBe(0);
    // No hay movimiento automático de sobrante.
    expect(await allMovements()).toHaveLength(0);
    // El dinero voluntario se registra como ingreso manual.
    await addManualMovement({ type: 'income', amountCents: 1000, date: '2026-11-20', description: 'Aporte voluntario', holderPlayerId: p1.id });
    expect(await allMovements()).toHaveLength(1);
  });

  it('registra asistencia con incidencia y estados independientes del pago', async () => {
    const p = await createPlayer('Ana Asistencia');
    const s = await createSession({ date: '2026-11-21', durationMinutes: 120, courtCostCents: 3000 });
    await addExistingParticipants(s.id, [p.id]);
    await setAttendance(s.id, p.id, 'late');
    let fresh = await getSession(s.id);
    expect(fresh.participants[0].attendance).toBe('late');
    expect(fresh.incidents.some((i) => i.type === 'attendance_changed')).toBe(true);
    // El pago no se modifica por la asistencia.
    expect(fresh.participants[0].paidCents).toBe(0);
    await setAttendance(s.id, p.id, 'left');
    fresh = await getSession(s.id);
    expect(fresh.participants[0].attendance).toBe('left');
    expect(fresh.participants[0].leftAt).toBeTruthy();
  });

  it('un set sin marcador pero con ganador suma estadísticas a las alineaciones reales', async () => {
    const ps: Player[] = [];
    for (let i = 1; i <= 4; i++) ps.push(await createPlayer(`Set Player ${i}`));
    const s = await createSession({ date: '2026-11-22', durationMinutes: 120, courtCostCents: 4000 });
    await addExistingParticipants(s.id, ps.map((p) => p.id));
    const teamA = await createTeam(s.id, { name: 'A', playerIds: [ps[0].id, ps[1].id] });
    const teamB = await createTeam(s.id, { name: 'B', playerIds: [ps[2].id, ps[3].id] });
    const match = await createMatch(s.id, {
      name: 'Partido winner-only',
      scheduledAt: new Date().toISOString(),
      teamAId: teamA.id,
      teamBId: teamB.id,
      setsCount: 1,
    });
    await saveSetOutcome(s.id, match.id, match.sets[0].id, { winnerSide: 'A' });
    const fresh = await getSession(s.id);
    const set = fresh.matches[0].sets[0];
    expect(set.scoreA).toBeNull();
    expect(set.winnerSide).toBe('A');
    const stats = computeStats([fresh]);
    expect(stats.get(ps[0].id)?.wins).toBe(1);
    expect(stats.get(ps[2].id)?.losses).toBe(1);
  });

  it('las transferencias mueven saldo entre responsables sin alterar el saldo general', async () => {
    const a = await createPlayer('Caja Ana');
    const b = await createPlayer('Caja Beto');
    await addManualMovement({ type: 'income', amountCents: 1000, date: '2026-11-23', description: 'Cobro', holderPlayerId: a.id });
    await addTransfer({ date: '2026-11-23', amountCents: 400, fromHolderPlayerId: a.id, toHolderPlayerId: b.id });
    const movements = await allMovements();
    const ledger = buildCashLedger(movements);
    // El ingreso sigue siendo el único que cambia el saldo general.
    expect(ledger.balanceCents).toBe(1000);
    const holders = buildHolderBalances(movements);
    const ha = holders.find((h) => h.holderId === a.id);
    const hb = holders.find((h) => h.holderId === b.id);
    expect(ha?.balanceCents).toBe(600);
    expect(hb?.balanceCents).toBe(400);
  });
});
