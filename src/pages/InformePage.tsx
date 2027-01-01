import { Check, Copy, Download, FileSpreadsheet, FileText, Printer, Share2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ATTENDANCE_META, attendanceOf } from '../domain/attendance';
import { computeBetTotals, computeSetBet } from '../domain/bets';
import { formatLongDate, formatTime, minutesToHoursLabel, todayStr } from '../domain/dates';
import { isFreeRental, summarizeFinance } from '../domain/finance';
import { formatSoles } from '../domain/money';
import { buildFinanceCsv, buildReportText } from '../domain/report';
import { getPlayedSets, matchOutcome, setWinnerSide } from '../domain/stats';
import { teamColor } from '../domain/teams';
import type { Session } from '../domain/types';
import { PayBadge, TeamPill } from '../ui/components';
import { useToast } from '../ui/feedback';
import { useSessionCtx } from './SessionLayout';

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // continuar con el método alternativo
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function ReportTeamRoster({ session }: { session: Session }) {
  if (session.teams.length === 0) return <p className="report-empty">Sin equipos registrados.</p>;
  return (
    <div className="report-teams">
      {session.teams.map((t) => {
        const c = teamColor(t.colorIndex);
        return (
          <div key={t.id} className="report-team">
            <span className="report-team-name" style={{ color: c.text }}>
              <span className="team-dot" style={{ background: c.solid }} />
              {t.name}
            </span>
            <span className="report-team-roster">
              {t.playerIds.map((id) => session.participants.find((p) => p.playerId === id)?.name ?? 'Jugador').join(', ') ||
                'Sin jugadores'}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function InformePage() {
  const { session } = useSessionCtx();
  const { success, error: toastError } = useToast();
  const [copied, setCopied] = useState(false);

  const fin = useMemo(() => summarizeFinance(session), [session]);
  const betTotals = useMemo(() => computeBetTotals(session), [session]);
  const free = isFreeRental(session);
  const text = useMemo(() => buildReportText(session), [session]);
  const filename = `informe-setpoint-${session.date}.txt`;

  const handleCopy = async () => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopied(true);
      success('Informe copiado al portapapeles.');
      window.setTimeout(() => setCopied(false), 2200);
    } else {
      toastError('No se pudo copiar automáticamente. Usa «Descargar .txt» o selecciona el texto.');
    }
  };

  const handleDownload = () => {
    downloadTextFile(filename, text);
    success('Informe descargado como archivo de texto.');
  };

  const handleCsv = () => {
    downloadTextFile(`finanzas-setpoint-${session.date}.csv`, buildFinanceCsv(session));
    success('Informe financiero CSV descargado.');
  };

  const handleShare = async () => {
    const nav = navigator as Navigator & { share?: (data: { title?: string; text?: string }) => Promise<void> };
    if (nav.share) {
      try {
        await nav.share({ title: `Informe SetPoint ${session.date}`, text });
        return;
      } catch {
        // El usuario canceló o falló: se intenta copiar.
      }
    }
    await handleCopy();
  };

  const handlePrint = () => {
    window.print();
  };

  const nameOf = (id: string) => session.participants.find((p) => p.playerId === id)?.name ?? 'Jugador';

  return (
    <div className="session-tab-panel informe-panel">
      <section className="card no-print">
        <div className="card-head-row">
          <div>
            <span className="eyebrow">Cierre de jornada</span>
            <h2 className="card-title">Informe diario</h2>
            <p className="card-subtitle">
              Se genera automáticamente con los datos actuales de la sesión. Puedes copiarlo como texto, descargarlo o
              imprimirlo / guardarlo en PDF.
            </p>
          </div>
          <div className="btn-row report-toolbar">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleShare()}>
              <Share2 size={16} /> Compartir
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleCopy()}>
              {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copiado' : 'Copiar'}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownload}>
              <Download size={16} /> .txt
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleCsv}>
              <FileSpreadsheet size={16} /> Finanzas .csv
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={handlePrint}>
              <Printer size={16} /> Imprimir / PDF
            </button>
          </div>
        </div>
      </section>

      <article className="report-sheet" id="informe-diario">
        <header className="report-head">
          <div>
            <span className="report-kicker">SetPoint · Informe diario</span>
            <h1>{formatLongDate(session.date)}</h1>
            <p>
              {session.venueName ? `${session.venueName} · ` : ''}
              {[session.startTime, session.endTime].filter(Boolean).join('–') ? `${[session.startTime, session.endTime].filter(Boolean).join(' – ')} · ` : ''}
              {minutesToHoursLabel(session.durationMinutes)} ·{' '}
              {free ? 'Cancha gratuita' : `Cancha ${formatSoles(session.courtCostCents)}`} ·{' '}
              {session.status === 'finished'
                ? `Finalizada${session.finishedAt ? ` a las ${formatTime(session.finishedAt)}` : ''}`
                : 'En curso'}
            </p>
          </div>
          <div className="report-head-side">
            <span className={`report-status ${session.status === 'active' ? 'is-active' : ''}`}>
              {session.status === 'active' ? 'EN CURSO' : 'FINALIZADA'}
            </span>
            <small>Generado {formatLongDate(todayStr())}</small>
          </div>
        </header>

        <section className="report-metrics">
          <div>
            <span>Participantes</span>
            <strong>{session.participants.length}</strong>
          </div>
          <div>
            <span>Asistencia</span>
            <strong>
              {session.participants.filter((p) => ['present', 'late', 'left'].includes(attendanceOf(p))).length}
            </strong>
          </div>
          <div>
            <span>{free ? 'Cancha' : 'Responsables'}</span>
            <strong>{free ? 'Gratis' : fin.responsibleCount}</strong>
          </div>
          <div>
            <span>{free ? 'Costo' : 'Recaudado'}</span>
            <strong>{free ? formatSoles(0) : formatSoles(fin.collectedCents)}</strong>
          </div>
          <div>
            <span>{fin.surplusCents >= 0 ? 'Sobrante a Caja' : 'Faltante'}</span>
            <strong>{formatSoles(Math.abs(fin.surplusCents))}</strong>
          </div>
        </section>

        <section className="report-section">
          <h2>1. Asistencia, dinero y aportes</h2>
          {free && (
            <p className="report-free-note">
              Cancha gratuita: no se calculan aportes de alquiler ni sobrantes. El dinero voluntario entregado al grupo se
              registra como ingreso manual en Caja.
            </p>
          )}
          <dl className="report-dl">
            <div>
              <dt>Lugar</dt>
              <dd>{session.venueName ?? 'No especificado'}</dd>
            </div>
            {!free && (
              <div>
                <dt>Costo de cancha</dt>
                <dd>{formatSoles(session.courtCostCents)}</dd>
              </div>
            )}
            {!free && (
              <div>
                <dt>Responsables del alquiler</dt>
                <dd>
                  {fin.responsibleCount} de {session.participants.length} participantes
                </dd>
              </div>
            )}
            {!free && (
              <div>
                <dt>Aporte automático por responsable</dt>
                <dd>
                  {fin.responsibleCount > 0
                    ? `${formatSoles(fin.autoDueCents)} (techo de costo ÷ responsables al siguiente S/ 0.10)`
                    : '—'}
                </dd>
              </div>
            )}
            {!free && (
              <div>
                <dt>Total esperado</dt>
                <dd>{formatSoles(fin.expectedTotalCents)}</dd>
              </div>
            )}
            {!free && (
              <div>
                <dt>Total recaudado</dt>
                <dd>{formatSoles(fin.collectedCents)}</dd>
              </div>
            )}
            {!free && (
              <div>
                <dt>Pagos completos</dt>
                <dd>
                  {fin.fullyPaidCount} de {fin.payableCount}
                  {fin.partialCount > 0 ? ` · ${fin.partialCount} parcial(es)` : ''}
                  {fin.unpaidCount > 0 ? ` · ${fin.unpaidCount} pendiente(s)` : ''}
                  {fin.freeCount > 0 ? ` · ${fin.freeCount} sin costo` : ''}
                </dd>
              </div>
            )}
            {!free && (
              <div>
                <dt>Pendiente de cobro</dt>
                <dd>{formatSoles(fin.pendingCents)}</dd>
              </div>
            )}
            {session.collectorPlayerId && (
              <div>
                <dt>Responsable de recaudación</dt>
                <dd>{nameOf(session.collectorPlayerId)}</dd>
              </div>
            )}
            {session.courtManagerName && (
              <div>
                <dt>Encargado de la cancha</dt>
                <dd>
                  {session.courtManagerName}
                  {session.courtPaidCents != null ? ` · entregado ${formatSoles(session.courtPaidCents)}` : ''}
                </dd>
              </div>
            )}
            {(session.surplusOwnerPlayerId ?? session.collectorPlayerId) && fin.surplusCents > 0 && (
              <div>
                <dt>Responsable del sobrante</dt>
                <dd>{nameOf(session.surplusOwnerPlayerId ?? (session.collectorPlayerId as string))}</dd>
              </div>
            )}
            {!free && (
              <div className="is-strong">
                <dt>{fin.surplusCents >= 0 ? 'Sobrante enviado a Caja' : 'Faltante por cubrir'}</dt>
                <dd>{formatSoles(Math.abs(fin.surplusCents))}</dd>
              </div>
            )}
          </dl>

          <table className="report-table report-attendance-table">
            <thead>
              <tr>
                <th>Participante</th>
                <th>Asistencia</th>
                <th>Entrada</th>
                <th>Salida</th>
              </tr>
            </thead>
            <tbody>
              {session.participants.map((p) => (
                <tr key={p.playerId}>
                  <td>{p.name}</td>
                  <td>
                    <span className={`report-att tone-${ATTENDANCE_META[attendanceOf(p)].tone}`}>
                      {ATTENDANCE_META[attendanceOf(p)].label}
                    </span>
                  </td>
                  <td className="num">{p.arrivedAt ? formatTime(p.arrivedAt) : '—'}</td>
                  <td className="num">{p.leftAt ? formatTime(p.leftAt) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {!free && fin.perParticipant.length > 0 && (
            <table className="report-table report-pay-table">
              <thead>
                <tr>
                  <th>Participante</th>
                  <th>Responsable</th>
                  <th className="num">Aporte</th>
                  <th className="num">Pagado</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {fin.perParticipant.map((pf) => (
                  <tr key={pf.playerId}>
                    <td>
                      {pf.name}
                      {pf.left && <span className="report-tag">retirado</span>}
                      {pf.isOverride && <span className="report-tag">manual</span>}
                    </td>
                    <td>{pf.pays ? 'Sí' : 'No'}</td>
                    <td className="num">{pf.pays ? formatSoles(pf.dueCents) : '—'}</td>
                    <td className="num">{pf.pays ? formatSoles(pf.paidCents) : '—'}</td>
                    <td>
                      {pf.pays ? <PayBadge status={pf.status} /> : <span className="chip chip-na">No paga cancha</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="report-section">
          <h2>2. Equipos</h2>
          <ReportTeamRoster session={session} />
        </section>

        <section className="report-section">
          <h2>3. Partidos y resultados</h2>
          {session.matches.length === 0 ? (
            <p className="report-empty">Sin partidos registrados.</p>
          ) : (
            <div className="report-matches">
              {session.matches.map((m) => {
                const a = session.teams.find((t) => t.id === m.teamAId);
                const b = session.teams.find((t) => t.id === m.teamBId);
                const out = matchOutcome(m);
                const played = getPlayedSets(m);
                return (
                  <div key={m.id} className="report-match">
                    <div className="report-match-head">
                      <strong>{m.name}</strong>
                      <span>
                        {a ? <TeamPill name={a.name} colorIndex={a.colorIndex} size="sm" /> : 'Equipo A'}{' '}
                        <span className="muted">vs</span>{' '}
                        {b ? <TeamPill name={b.name} colorIndex={b.colorIndex} size="sm" /> : 'Equipo B'}
                      </span>
                      <strong className="report-match-score">
                        {!out.hasResult
                          ? 'Sin resultado'
                          : out.isDraw
                            ? `Empate ${out.setsA}–${out.setsB}`
                            : `Gana ${out.winnerSide === 'A' ? a?.name ?? 'Equipo A' : b?.name ?? 'Equipo B'} ${Math.max(out.setsA, out.setsB)}–${Math.min(out.setsA, out.setsB)}`}
                      </strong>
                    </div>
                    {played.length > 0 && (
                      <ul className="report-sets">
                        {played.map((s) => {
                          const w = setWinnerSide(s);
                          const winnerTeam = w === 'A' ? a?.name ?? 'Equipo A' : b?.name ?? 'Equipo B';
                          const winners = w === 'A' ? s.lineupA : s.lineupB;
                          const losers = w === 'A' ? s.lineupB : s.lineupA;
                          const settlement = computeSetBet(s);
                          return (
                            <li key={s.id} className="report-set">
                              <div className="report-set-head">
                                <strong>Set {s.number}</strong>
                                <span>Ganó {winnerTeam}</span>
                              </div>
                              <div className="report-set-teams">
                                <span className="report-set-side is-win">
                                  <strong>Ganadores ({winnerTeam}):</strong>{' '}
                                  {winners.map((id) => nameOf(id)).join(', ') || '—'}
                                  {settlement && (
                                    <> <strong>(+{formatSoles(settlement.winners[0]?.netCents ?? 0)} c/u)</strong></>
                                  )}
                                </span>
                                <span className="report-set-side is-lose">
                                  <strong>Perdedores:</strong> {losers.map((id) => nameOf(id)).join(', ') || '—'}
                                  {settlement && (
                                    <> <strong>(−{formatSoles(settlement.betCentsPerPerson)} c/u)</strong></>
                                  )}
                                </span>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {m.observations && <p className="report-obs">Observaciones: {m.observations}</p>}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {betTotals.length > 0 && (
          <section className="report-section">
            <h2>4. Apuestas por set (total por jugador)</h2>
            <p className="report-free-note">
              Apuestas entre jugadores: no pasan por Caja. Cada perdedor paga su apuesta y el pozo se reparte entre los
              ganadores del set.
            </p>
            <table className="report-table">
              <thead>
                <tr>
                  <th>Jugador</th>
                  <th className="num">Sets apostados</th>
                  <th className="num">Ganó</th>
                  <th className="num">Perdió</th>
                  <th className="num">Neto</th>
                </tr>
              </thead>
              <tbody>
                {betTotals.map((t) => (
                  <tr key={t.playerId}>
                    <td>{nameOf(t.playerId)}</td>
                    <td className="num">{t.setsBet}</td>
                    <td className="num">{t.wonCents > 0 ? `+${formatSoles(t.wonCents)}` : '—'}</td>
                    <td className="num">{t.lostCents > 0 ? `−${formatSoles(t.lostCents)}` : '—'}</td>
                    <td className={`num ${t.netCents > 0 ? 'money-good' : t.netCents < 0 ? 'money-bad' : ''}`}>
                      {t.netCents > 0 ? `+${formatSoles(t.netCents)}` : t.netCents < 0 ? `−${formatSoles(-t.netCents)}` : formatSoles(0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <section className="report-section">
          <h2>{betTotals.length > 0 ? '5' : '4'}. Incidencias recientes</h2>
          {session.incidents.length === 0 ? (
            <p className="report-empty">Sin incidencias registradas.</p>
          ) : (
            <ul className="report-incidents">
              {[...session.incidents]
                .sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0))
                .slice(0, 12)
                .map((inc) => (
                  <li key={inc.id}>
                    <time>{formatTime(inc.at)}</time>
                    <span>{inc.description}</span>
                  </li>
                ))}
            </ul>
          )}
          {session.incidents.length > 12 && (
            <p className="report-more">
              … y {session.incidents.length - 12} incidencia{session.incidents.length - 12 === 1 ? '' : 's'} más en el
              historial de la sesión.
            </p>
          )}
        </section>

        {(session.notes || fin.hasOverrides) && (
          <section className="report-section">
            <h2>{betTotals.length > 0 ? '6' : '5'}. Observaciones</h2>
            {session.notes && <p className="report-notes">{session.notes}</p>}
            {fin.hasOverrides && (
              <p className="report-notes">
                Esta sesión incluye aportes manuales que reemplazan el cálculo automático para las personas indicadas en
                la tabla.
              </p>
            )}
          </section>
        )}

        <footer className="report-foot">
          <FileText size={15} aria-hidden="true" />
          <span>
            SetPoint · Informe generado automáticamente desde los datos de la jornada.
            {session.venueName ? ` ${session.venueName} ·` : ''}{' '}
            {free ? 'Cancha gratuita' : `Cancha ${formatSoles(session.courtCostCents)}`} · {session.participants.length}{' '}
            participantes · {session.matches.length} {session.matches.length === 1 ? 'partido' : 'partidos'}.
          </span>
        </footer>
      </article>
    </div>
  );
}
