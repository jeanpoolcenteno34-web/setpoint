import { ATTENDANCE_META, attendanceOf } from './attendance';
import { computeBetTotals, computeSetBet } from './bets';
import { formatLongDate, formatTime, minutesToHoursLabel } from './dates';
import { isFreeRental, summarizeFinance } from './finance';
import { formatSoles } from './money';
import { getPlayedSets, matchOutcome, setWinnerSide } from './stats';
import type { Session } from './types';

function nameOf(session: Session, playerId: string): string {
  return session.participants.find((p) => p.playerId === playerId)?.name ?? 'Jugador';
}

function teamName(session: Session, teamId: string | undefined, fallback: string): string {
  if (!teamId) return fallback;
  return session.teams.find((t) => t.id === teamId)?.name ?? fallback;
}

/** Resumen en texto plano del informe diario (para copiar/compartir). */
export function buildReportText(session: Session): string {
  const finance = summarizeFinance(session);
  const free = isFreeRental(session);
  const lines: string[] = [];
  lines.push(`INFORME DIARIO · ${formatLongDate(session.date).toUpperCase()}`);
  lines.push(`Estado: ${session.status === 'finished' ? 'Finalizada' : 'En curso'}${session.finishedAt ? ` (${formatTime(session.finishedAt)})` : ''}`);
  if (session.venueName) lines.push(`Lugar: ${session.venueName}`);
  const schedule = [session.startTime, session.endTime].filter(Boolean).join(' – ');
  if (schedule) lines.push(`Horario: ${schedule}`);
  lines.push(
    free
      ? `Cancha: GRATUITA · ${minutesToHoursLabel(session.durationMinutes)}`
      : `Cancha: ${formatSoles(session.courtCostCents)} · ${minutesToHoursLabel(session.durationMinutes)}`
  );
  lines.push('');

  lines.push(`ASISTENCIA Y PARTICIPANTES (${session.participants.length})`);
  for (const p of session.participants) {
    const att = ATTENDANCE_META[attendanceOf(p)].label;
    let detail: string;
    if (free) {
      detail = att;
    } else if (!p.pays) {
      detail = `${att} · no paga cancha`;
    } else {
      const pf = finance.perParticipant.find((x) => x.playerId === p.playerId);
      if (pf?.status === 'paid') detail = `${att} · pagó ${formatSoles(pf.paidCents)}`;
      else if (pf?.status === 'partial') detail = `${att} · pagó ${formatSoles(pf.paidCents)} · debe ${formatSoles(pf.pendingCents)}`;
      else if (pf?.status === 'free') detail = `${att} · sin costo`;
      else detail = `${att} · pendiente ${formatSoles(pf?.dueCents ?? 0)}`;
      if (p.dueOverrideCents != null) detail += ' · aporte manual';
    }
    lines.push(`- ${p.name}: ${detail}`);
  }
  lines.push('');

  if (free) {
    lines.push('DINERO: jornada en cancha gratuita, sin aportes obligatorios ni sobrante de alquiler.');
  } else {
    lines.push(`DINERO`);
    lines.push(`- Costo de cancha: ${formatSoles(session.courtCostCents)}`);
    lines.push(`- Responsables del alquiler: ${finance.responsibleCount}`);
    lines.push(`- Aporte automático: ${formatSoles(finance.autoDueCents)}`);
    lines.push(`- Esperado: ${formatSoles(finance.expectedTotalCents)}`);
    lines.push(`- Recaudado: ${formatSoles(finance.collectedCents)}`);
    lines.push(`- Pagos: ${finance.fullyPaidCount} de ${finance.payableCount} completos${finance.partialCount ? `, ${finance.partialCount} parcial(es)` : ''}`);
    if (session.collectorPlayerId) lines.push(`- Responsable de recaudación: ${nameOf(session, session.collectorPlayerId)}`);
    if (session.courtManagerName) {
      lines.push(
        `- Encargado de cancha: ${session.courtManagerName}${session.courtPaidCents != null ? ` · entregado ${formatSoles(session.courtPaidCents)}` : ''}`
      );
    }
    const ownerId = session.surplusOwnerPlayerId ?? session.collectorPlayerId;
    if (ownerId && finance.surplusCents > 0) lines.push(`- Responsable del sobrante: ${nameOf(session, ownerId)}`);
    if (finance.surplusCents >= 0) lines.push(`- Sobrante a caja: ${formatSoles(finance.surplusCents)}`);
    else lines.push(`- Faltante: ${formatSoles(finance.faltanteCents)}`);
  }
  lines.push('');

  lines.push(`EQUIPOS (${session.teams.length})`);
  if (session.teams.length === 0) lines.push('- Sin equipos registrados');
  for (const t of session.teams) {
    lines.push(`- ${t.name}: ${t.playerIds.map((id) => nameOf(session, id)).join(', ') || 'Sin jugadores'}`);
  }
  lines.push('');

  lines.push(`PARTIDOS (${session.matches.length})`);
  if (session.matches.length === 0) lines.push('- Sin partidos registrados');
  for (const m of session.matches) {
    const a = teamName(session, m.teamAId, 'Equipo A');
    const b = teamName(session, m.teamBId, 'Equipo B');
    const out = matchOutcome(m);
    const played = getPlayedSets(m);
    lines.push(`- ${m.name}: ${a} vs ${b}`);
    if (played.length === 0) {
      lines.push('  Sin resultados registrados');
    } else {
      const result = out.isDraw
        ? `Empate ${out.setsA}–${out.setsB}`
        : `Gana ${out.winnerSide === 'A' ? a : b} ${Math.max(out.setsA, out.setsB)}–${Math.min(out.setsA, out.setsB)}`;
      lines.push(`  ${result}`);
      for (const s of played) {
        const w = setWinnerSide(s);
        const winners = w === 'A' ? s.lineupA : s.lineupB;
        const losers = w === 'A' ? s.lineupB : s.lineupA;
        const settlement = computeSetBet(s);
        lines.push(`  Set ${s.number}: ganó ${w === 'A' ? a : b}`);
        if (settlement) {
          lines.push(
            `    Apuesta: ${formatSoles(settlement.betCentsPerPerson)} por persona · Cada ganador +${formatSoles(settlement.winners[0]?.netCents ?? 0)} · Cada perdedor −${formatSoles(settlement.betCentsPerPerson)}`
          );
        }
        lines.push(`    Ganadores: ${winners.map((id) => nameOf(session, id)).join(', ') || '—'}`);
        lines.push(`    Perdedores: ${losers.map((id) => nameOf(session, id)).join(', ') || '—'}`);
      }
    }
    if (m.observations) lines.push(`  Observaciones: ${m.observations}`);
  }
  lines.push('');

  const betTotals = computeBetTotals(session);
  if (betTotals.length > 0) {
    lines.push(`APUESTAS POR JUGADOR (registro entre jugadores, no pasa por Caja)`);
    for (const t of betTotals) {
      const net =
        t.netCents > 0 ? `+${formatSoles(t.netCents)}` : t.netCents < 0 ? `−${formatSoles(-t.netCents)}` : formatSoles(0);
      lines.push(
        `- ${nameOf(session, t.playerId)}: ${t.setsBet} set(s) · ganó ${formatSoles(t.wonCents)} · perdió ${formatSoles(t.lostCents)} · neto ${net}`
      );
    }
    lines.push('');
  }

  lines.push(`INCIDENCIAS (${session.incidents.length})`);
  const recent = [...session.incidents].reverse().slice(0, 12);
  for (const inc of recent) {
    lines.push(`- ${formatTime(inc.at)} · ${inc.description}`);
  }
  if (session.incidents.length > recent.length) lines.push(`- … y ${session.incidents.length - recent.length} más en la sesión`);
  if (session.notes) {
    lines.push('');
    lines.push('OBSERVACIONES');
    lines.push(session.notes);
  }
  return lines.join('\n');
}

/** CSV del detalle financiero de la jornada (para Excel / compartir). */
export function buildFinanceCsv(session: Session): string {
  const fin = summarizeFinance(session);
  const free = isFreeRental(session);
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const rows: string[] = [];
  rows.push(['Participante', 'Asistencia', 'Responsable cancha', 'Aporte', 'Pagado', 'Estado'].map(esc).join(';'));
  for (const p of session.participants) {
    const pf = fin.perParticipant.find((x) => x.playerId === p.playerId);
    rows.push(
      [
        p.name,
        ATTENDANCE_META[attendanceOf(p)].label,
        free ? 'No aplica (gratuita)' : p.pays ? 'Sí' : 'No',
        free ? '0.00' : ((pf?.dueCents ?? 0) / 100).toFixed(2),
        free ? '0.00' : ((pf?.paidCents ?? 0) / 100).toFixed(2),
        free ? 'Gratuita' : pf?.status ?? '',
      ]
        .map(esc)
        .join(';')
    );
  }
  rows.push('');
  rows.push([esc('Costo cancha'), esc((session.courtCostCents / 100).toFixed(2))].join(';'));
  rows.push([esc('Recaudado'), esc((fin.collectedCents / 100).toFixed(2))].join(';'));
  rows.push([esc('Sobrante'), esc((Math.max(0, fin.surplusCents) / 100).toFixed(2))].join(';'));
  if (session.collectorPlayerId) rows.push([esc('Recaudador'), esc(nameOf(session, session.collectorPlayerId))].join(';'));
  if (session.courtManagerName)
    rows.push([esc('Encargado cancha'), esc(`${session.courtManagerName}${session.courtPaidCents != null ? ` (${(session.courtPaidCents / 100).toFixed(2)})` : ''}`)].join(';'));
  return '﻿' + rows.join('\r\n');
}
