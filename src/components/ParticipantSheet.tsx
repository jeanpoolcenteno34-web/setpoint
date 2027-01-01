import { CircleDollarSign, Clock, HandCoins, LogIn, LogOut, Pencil, TriangleAlert, Trash2, UserCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ATTENDANCE_META, ATTENDANCE_ORDER, attendanceOf } from '../domain/attendance';
import { formatDateTime, formatTime } from '../domain/dates';
import { isFreeRental, payStatusFor, payStatusLabel, summarizeFinance } from '../domain/finance';
import { centsToInput, formatSoles, parseMoneyToCents } from '../domain/money';
import type { AttendanceStatus, Session, SessionParticipant } from '../domain/types';
import {
  removeParticipant,
  setAttendance,
  setDueOverride,
  setParticipantLeft,
  setParticipantPaid,
  setParticipantPays,
} from '../services/participantService';
import { InlineNote, PayBadge, PlayerAvatar, Switch } from '../ui/components';
import { useConfirm, useToast } from '../ui/feedback';
import { Modal } from '../ui/Modal';

export function ParticipantSheet({
  open,
  onClose,
  session,
  playerId,
}: {
  open: boolean;
  onClose: () => void;
  session: Session;
  playerId: string | null;
}) {
  const participant = playerId ? session.participants.find((p) => p.playerId === playerId) : undefined;
  return (
    <Modal
      open={open && Boolean(participant)}
      onClose={onClose}
      title={
        participant ? (
          <span className="sheet-title">
            <PlayerAvatar name={participant.name} size="md" />
            <span>
              {participant.name}
              {Boolean(participant.leftAt) && <span className="chip chip-neutral">Retirado</span>}
            </span>
          </span>
        ) : (
          'Participante'
        )
      }
      subtitle={participant ? `En la sesión desde ${formatDateTime(participant.joinedAt)}` : undefined}
      footer={
        <button type="button" className="btn btn-primary btn-block" onClick={onClose}>
          Listo
        </button>
      }
    >
      {participant && (
        <ParticipantSheetBody
          key={`${participant.playerId}:${participant.joinedAt}`}
          session={session}
          participant={participant}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}

function ParticipantSheetBody({
  session,
  participant,
  onClose,
}: {
  session: Session;
  participant: SessionParticipant;
  onClose: () => void;
}) {
  const { success, error: toastError } = useToast();
  const confirm = useConfirm();

  const fin = summarizeFinance(session);
  const freeRental = isFreeRental(session);
  const currentAttendance = attendanceOf(participant);
  const pf = fin.perParticipant.find((x) => x.playerId === participant.playerId);
  const pays = participant.pays;
  const due = pf?.dueCents ?? 0;
  const autoDue = pf?.autoDueCents ?? 0;
  const paid = pays ? participant.paidCents : 0;
  const isOverride = pays && participant.dueOverrideCents !== null && participant.dueOverrideCents !== undefined;
  const status = payStatusFor(pays, due, paid);

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [paidText, setPaidText] = useState(centsToInput(paid));
  const [editingOverride, setEditingOverride] = useState(false);
  const [overrideText, setOverrideText] = useState(centsToInput(due));
  const [overrideNote, setOverrideNote] = useState(participant.overrideNote ?? '');

  useEffect(() => {
    setPaidText(centsToInput(pays ? participant.paidCents : 0));
  }, [participant.paidCents, pays]);

  useEffect(() => {
    if (editingOverride) return;
    setOverrideText(centsToInput(isOverride ? due : autoDue));
    setOverrideNote(participant.overrideNote ?? '');
  }, [due, autoDue, isOverride, participant.overrideNote, editingOverride]);

  const run = async (key: string, action: () => Promise<unknown>, okMessage?: string) => {
    setBusy(key);
    setError(null);
    try {
      await action();
      if (okMessage) success(okMessage);
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Ocurrió un error inesperado.';
      setError(msg);
      toastError(msg);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const handlePays = async (next: boolean) => {
    if (!next && participant.paidCents > 0) {
      const ok = await confirm({
        title: `${participant.name} dejará de aportar`,
        message: `Tiene ${formatSoles(participant.paidCents)} registrados como pago. Al marcarlo como «no paga cancha» se eliminará ese pago y se recalculará el aporte de los demás responsables.`,
        confirmLabel: 'Sí, no paga cancha',
        tone: 'warning',
      });
      if (!ok) return;
    }
    if (!next && isOverride) {
      const ok = await confirm({
        title: 'Se quitará el aporte manual',
        message: 'Al dejar de ser responsable del alquiler también se eliminará su aporte manual.',
        confirmLabel: 'Continuar',
        tone: 'warning',
      });
      if (!ok) return;
    }
    await run('pays', () => setParticipantPays(session.id, participant.playerId, next), next ? `${participant.name} ahora paga la cancha.` : `${participant.name} ya no paga la cancha.`);
  };

  const savePaid = async (cents: number) => {
    const ok = await run('paid', () => setParticipantPaid(session.id, participant.playerId, cents));
    if (ok) {
      setPaidText(centsToInput(cents));
      success(
        cents === 0
          ? `${participant.name} quedó como pendiente.`
          : `Pago de ${participant.name}: ${formatSoles(cents)}.`
      );
    }
  };

  const submitCustomPaid = async () => {
    const cents = parseMoneyToCents(paidText);
    if (cents === null) {
      setError('Ingresa un monto válido (máximo 2 decimales, sin negativos).');
      return;
    }
    if (cents === paid) {
      setError('El monto ingresado es igual al ya registrado.');
      return;
    }
    await savePaid(cents);
  };

  const startOverride = () => {
    setEditingOverride(true);
    setOverrideText(centsToInput(isOverride ? due : autoDue));
    setOverrideNote(participant.overrideNote ?? '');
    setError(null);
  };

  const submitOverride = async () => {
    const cents = parseMoneyToCents(overrideText);
    if (cents === null) {
      setError('Ingresa un aporte manual válido (máximo 2 decimales, sin negativos).');
      return;
    }
    const ok = await run(
      'override',
      () => setDueOverride(session.id, participant.playerId, cents, overrideNote),
      `Aporte de ${participant.name} fijado manualmente en ${formatSoles(cents)}.`
    );
    if (ok) setEditingOverride(false);
  };

  const clearOverride = async () => {
    const ok = await run(
      'override',
      () => setDueOverride(session.id, participant.playerId, null),
      `Aporte automático restaurado para ${participant.name}.`
    );
    if (ok) setEditingOverride(false);
  };

  const toggleLeft = async () => {
    const leaving = !participant.leftAt;
    const ok = await run(
      'left',
      () => setParticipantLeft(session.id, participant.playerId, leaving),
      leaving ? `Se registró el retiro de ${participant.name}.` : `Se registró el reingreso de ${participant.name}.`
    );
    if (ok) {
      // El retiro no elimina a la persona ni sus pagos; solo deja constancia.
    }
  };

  const changeAttendance = async (status: AttendanceStatus) => {
    if (status === currentAttendance) return;
    await run(
      `att-${status}`,
      () => setAttendance(session.id, participant.playerId, status),
      `Asistencia de ${participant.name}: ${ATTENDANCE_META[status].label}.`
    );
  };

  const handleRemove = async () => {
    const ok = await confirm({
      title: `¿Quitar a ${participant.name} de la sesión?`,
      message:
        paid > 0
          ? `Se eliminará también su pago de ${formatSoles(paid)} y se recalculará el aporte del resto. Si solo se retiró antes de terminar, usa «Registrar retiro» para conservar su historial y su pago.`
          : 'Se quitará de la lista de participantes de esta sesión. No se borra de la lista general de jugadores.',
      confirmLabel: 'Quitar de la sesión',
      tone: 'danger',
    });
    if (!ok) return;
    setBusy('remove');
    setError(null);
    try {
      await removeParticipant(session.id, participant.playerId);
      success(`${participant.name} fue quitado de la sesión.`);
      onClose();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'No se pudo quitar al participante.';
      setError(msg);
      toastError(msg);
    } finally {
      setBusy(null);
    }
  };

  const customPaidCents = parseMoneyToCents(paidText);
  const customOverrideCents = parseMoneyToCents(overrideText);

  return (
    <div className="form-stack sheet-stack">
      {/* Asistencia */}
      <section className="sheet-section">
        <div className="sheet-section-head">
          <h4>
            <Clock size={16} /> Asistencia
          </h4>
          <span className={`attendance-pill tone-${ATTENDANCE_META[currentAttendance].tone}`}>
            {ATTENDANCE_META[currentAttendance].label}
          </span>
        </div>
        <div className="attendance-grid">
          {ATTENDANCE_ORDER.map((st) => (
            <button
              key={st}
              type="button"
              className={`attendance-btn tone-${ATTENDANCE_META[st].tone}${currentAttendance === st ? ' is-active' : ''}`}
              disabled={busy !== null}
              onClick={() => void changeAttendance(st)}
            >
              {ATTENDANCE_META[st].label}
            </button>
          ))}
        </div>
        <p className="sheet-explain">
          {participant.arrivedAt ? `Entrada: ${formatTime(participant.arrivedAt)}` : 'Sin hora de entrada registrada.'}
          {participant.leftAt ? ` · Salida: ${formatTime(participant.leftAt)}` : ''}
        </p>
        <p className="field-hint">
          La asistencia es independiente del pago y del deporte: no modifica aportes, equipos ni estadísticas.
        </p>
      </section>

      {!freeRental ? (
        <>
      {/* Responsabilidad */}
      <section className="sheet-section">
        <div className="sheet-toggle-row">
          <div className="sheet-toggle-text">
            <strong>
              <UserCheck size={16} /> Responsable del alquiler
            </strong>
            <p>
              {pays
                ? 'Comparte el costo de la cancha. Su aporte se calcula entre todos los responsables.'
                : 'No paga la cancha. Igual puede jugar, estar en equipos, partidos y estadísticas.'}
            </p>
          </div>
          <Switch checked={pays} onChange={(next) => void handlePays(next)} label="Responsable del alquiler" disabled={busy !== null} />
        </div>
      </section>

      {pays ? (
        <>
          {/* Aporte */}
          <section className="sheet-section">
            <div className="sheet-section-head">
              <h4>
                <HandCoins size={16} /> Aporte individual
              </h4>
              <span className="sheet-amount">{formatSoles(due)}</span>
            </div>
            <p className="sheet-explain">
              {isOverride
                ? `Aporte manual. El automático sería ${formatSoles(autoDue)} (costo entre ${fin.responsibleCount} responsables).`
                : `Automático: ${formatSoles(session.courtCostCents)} entre ${fin.responsibleCount} responsable${fin.responsibleCount === 1 ? '' : 's'}, redondeado hacia arriba al siguiente S/ 0.10.`}
            </p>

            {isOverride && !editingOverride && (
              <div className="override-active">
                <InlineNote tone="warning" icon={<CircleDollarSign size={17} />}>
                  Aporte manual de <strong>{formatSoles(due)}</strong>
                  {participant.overrideNote ? ` · Motivo: ${participant.overrideNote}` : ' · Sin motivo indicado'}.
                </InlineNote>
                <div className="btn-row">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={startOverride} disabled={busy !== null}>
                    <Pencil size={15} /> Cambiar monto
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void clearOverride()} disabled={busy !== null}>
                    Volver al automático
                  </button>
                </div>
              </div>
            )}

            {!isOverride && !editingOverride && (
              <button type="button" className="link-btn" onClick={startOverride} disabled={busy !== null}>
                <Pencil size={15} /> Corregir este aporte manualmente
              </button>
            )}

            {editingOverride && (
              <div className="subform">
                <div className="form-grid-2">
                  <div className="field">
                    <label htmlFor="ov-amount">Aporte manual</label>
                    <div className="input-prefix">
                      <span>S/</span>
                      <input
                        id="ov-amount"
                        className="input"
                        inputMode="decimal"
                        value={overrideText}
                        onChange={(e) => {
                          setOverrideText(e.target.value);
                          setError(null);
                        }}
                        autoComplete="off"
                      />
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="ov-note">Motivo (opcional)</label>
                    <input
                      id="ov-note"
                      className="input"
                      value={overrideNote}
                      onChange={(e) => setOverrideNote(e.target.value)}
                      placeholder="Ej.: invitado, acordó otro monto…"
                      maxLength={140}
                    />
                  </div>
                </div>
                <p className="field-hint">
                  El aporte manual solo cambia el monto de esta persona en esta sesión; queda registrado en Incidencias.
                  {customOverrideCents === 0 ? ' Con S/ 0.00 figura como «sin costo».' : ''}
                </p>
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void submitOverride()}
                    disabled={busy !== null || customOverrideCents === null}
                  >
                    {busy === 'override' ? 'Guardando…' : 'Aplicar aporte manual'}
                  </button>
                  {isOverride && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void clearOverride()}
                      disabled={busy !== null}
                    >
                      Volver al automático
                    </button>
                  )}
                  {!isOverride && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingOverride(false)} disabled={busy !== null}>
                      Cancelar
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Pago */}
          <section className="sheet-section">
            <div className="sheet-section-head">
              <h4>
                <CircleDollarSign size={16} /> Pago registrado
              </h4>
              <PayBadge status={status} />
            </div>
            <div className="paid-summary">
              <div>
                <span className="eyebrow">Pagado</span>
                <strong>{formatSoles(paid)}</strong>
              </div>
              <div>
                <span className="eyebrow">Debe</span>
                <strong className={due - paid > 0 ? 'money-bad' : ''}>{formatSoles(Math.max(0, due - paid))}</strong>
              </div>
              <div>
                <span className="eyebrow">Estado</span>
                <strong>{payStatusLabel(status)}</strong>
              </div>
            </div>

            {due > 0 ? (
              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn-success btn-sm"
                  onClick={() => void savePaid(due)}
                  disabled={busy !== null || paid === due}
                >
                  {paid === due ? 'Pago completo' : `Pagó completo (${formatSoles(due)})`}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void savePaid(0)}
                  disabled={busy !== null || paid === 0}
                >
                  Dejar pendiente
                </button>
              </div>
            ) : (
              <p className="field-hint">Su aporte es S/ 0.00: no hay nada que cobrar.</p>
            )}

            <div className="paid-custom">
              <div className="field">
                <label htmlFor="paid-amount">Otro monto pagado (pago parcial o adelanto)</label>
                <div className="inline-form-row">
                  <div className="input-prefix">
                    <span>S/</span>
                    <input
                      id="paid-amount"
                      className="input"
                      inputMode="decimal"
                      value={paidText}
                      onChange={(e) => {
                        setPaidText(e.target.value);
                        setError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void submitCustomPaid();
                        }
                      }}
                      autoComplete="off"
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void submitCustomPaid()}
                    disabled={busy !== null || customPaidCents === null}
                  >
                    {busy === 'paid' ? 'Guardando…' : 'Guardar pago'}
                  </button>
                </div>
                <p className="field-hint">
                  Lo recaudado se compara con el costo de la cancha: si sobra, pasa a Caja automáticamente; si falta, se
                  muestra como faltante.
                </p>
              </div>
            </div>
          </section>
        </>
        ) : (
          <InlineNote tone="info">
            {participant.name} no aporta para la cancha en esta sesión. Si vuelve a ser responsable, se recalculará el
            aporte automático de todos.
          </InlineNote>
        )}
        </>
      ) : (
        <InlineNote tone="success">
          Esta jornada es en cancha gratuita: no hay aportes obligatorios de alquiler ni sobrantes automáticos. Si
          alguien entrega dinero voluntariamente, regístralo como ingreso manual en Caja con su responsable.
        </InlineNote>
      )}

      {error && (
        <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
          {error}
        </InlineNote>
      )}

      {/* Estado en la sesión */}
      <section className="sheet-section">
        <h4>Estado en la sesión</h4>
        <p className="sheet-explain">
          {participant.leftAt
            ? 'Marcado como retirado: conserva su pago y su historial. Si vuelve a jugar, registra su reingreso.'
            : 'Si se retiró antes de terminar la jornada, regístralo para conservar su historial y su pago. Retirarlo no lo elimina de la sesión.'}
        </p>
        <div className="btn-row">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void toggleLeft()} disabled={busy !== null}>
            {participant.leftAt ? <LogIn size={15} /> : <LogOut size={15} />}
            {busy === 'left' ? 'Guardando…' : participant.leftAt ? 'Registrar reingreso' : 'Registrar retiro'}
          </button>
          <button
            type="button"
            className="btn btn-danger-outline btn-sm"
            onClick={() => void handleRemove()}
            disabled={busy !== null}
          >
            <Trash2 size={15} /> Quitar de la sesión
          </button>
        </div>
      </section>
    </div>
  );
}
