import { TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { autoDueCents, centsToInput, formatSoles, parseMoneyToCents } from '../domain/money';
import type { Session, Venue } from '../domain/types';
import { updateSessionInfo } from '../services/sessionService';
import { useToast } from '../ui/feedback';
import { useVenues } from '../ui/hooks';
import { InlineNote } from '../ui/components';
import { Modal } from '../ui/Modal';
import { VenuePicker } from './VenuePicker';

function hoursTextFromMinutes(minutes: number): string {
  const h = minutes / 60;
  return Number.isInteger(h) ? String(h) : String(h).replace('.', ',');
}

export function EditSessionModal({
  open,
  onClose,
  session,
  focusCost = false,
}: {
  open: boolean;
  onClose: () => void;
  session: Session;
  focusCost?: boolean;
}) {
  const { success } = useToast();
  const venues = useVenues();
  const responsibleCount = useMemo(
    () => session.participants.filter((p) => p.pays).length,
    [session.participants]
  );

  const [date, setDate] = useState(session.date);
  const [hoursText, setHoursText] = useState(hoursTextFromMinutes(session.durationMinutes));
  const [costText, setCostText] = useState(centsToInput(session.courtCostCents));
  const [notes, setNotes] = useState(session.notes ?? '');
  const [venue, setVenue] = useState<Venue | null>(null);
  const [freeToggle, setFreeToggle] = useState(session.rentalMode === 'free');
  const [startTime, setStartTime] = useState(session.startTime ?? '');
  const [endTime, setEndTime] = useState(session.endTime ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDate(session.date);
    setHoursText(hoursTextFromMinutes(session.durationMinutes));
    setCostText(centsToInput(session.courtCostCents));
    setNotes(session.notes ?? '');
    setFreeToggle(session.rentalMode === 'free');
    setStartTime(session.startTime ?? '');
    setEndTime(session.endTime ?? '');
    setVenue(venues?.find((v) => v.id === session.venueId) ?? null);
    setError(null);
    setBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, session.id]);

  const isFree = freeToggle || venue?.pricingMode === 'free';
  const parsedCost = isFree ? 0 : parseMoneyToCents(costText);
  const normalizedHours = hoursText.replace(',', '.');
  const parsedHours = Number(normalizedHours);
  const hoursValid =
    normalizedHours.trim() !== '' && Number.isFinite(parsedHours) && parsedHours >= 0.25 && parsedHours <= 12;
  const minutes = hoursValid ? Math.round(parsedHours * 60) : null;

  const paidTotal = session.participants.reduce((acc, p) => acc + (p.pays ? p.paidCents : 0), 0);
  const venueName = venue?.name ?? session.venueName ?? '';
  const willChange =
    date !== session.date ||
    minutes !== session.durationMinutes ||
    parsedCost !== session.courtCostCents ||
    notes.trim() !== (session.notes ?? '') ||
    (venue?.id ?? null) !== (session.venueId ?? null) ||
    venueName !== (session.venueName ?? '') ||
    (isFree ? 'free' : 'paid') !== (session.rentalMode ?? 'paid') ||
    (startTime || null) !== (session.startTime ?? null) ||
    (endTime || null) !== (session.endTime ?? null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!date) {
      setError('Selecciona una fecha válida.');
      return;
    }
    if (!hoursValid || minutes === null) {
      setError('La duración debe ser entre 0.25 y 12 horas.');
      return;
    }
    if (parsedCost === null) {
      setError('Ingresa un costo de cancha válido (máximo 2 decimales).');
      return;
    }
    setBusy(true);
    try {
      await updateSessionInfo(session.id, {
        date,
        durationMinutes: minutes,
        courtCostCents: parsedCost,
        notes,
        venueId: venue?.id ?? (venueName ? session.venueId ?? null : null),
        venueName: venue ? venue.name : venueName.trim() ? venueName : null,
        rentalMode: isFree ? 'free' : 'paid',
        startTime: startTime || null,
        endTime: endTime || null,
      });
      success(willChange ? 'Datos de la sesión actualizados.' : 'Sin cambios en la sesión.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la sesión.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Datos de la jornada"
      subtitle="Lugar, horario, duración y costo. Cada cambio queda en Incidencias con su valor anterior y nuevo."
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="submit" form="edit-session-form" className="btn btn-primary" disabled={busy || !willChange}>
            {busy ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </>
      }
    >
      <form id="edit-session-form" className="form-stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor="es-date">Fecha</label>
          <input
            id="es-date"
            className="input"
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setError(null);
            }}
            required
          />
          <p className="field-hint">Puedes registrar varias jornadas en la misma fecha (distinto lugar u horario).</p>
        </div>

        <div className="field">
          <span className="field-label">Lugar / cancha (opcional)</span>
          <VenuePicker venues={venues} valueId={venue?.id ?? session.venueId ?? null} onPick={setVenue} />
        </div>

        <div className="field">
          <span className="field-label">Horario (opcional)</span>
          <div className="time-row">
            <input
              className="input"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              aria-label="Hora de inicio"
            />
            <span className="time-sep">a</span>
            <input
              className="input"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              aria-label="Hora de finalización"
            />
          </div>
        </div>

        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="es-hours">Duración</label>
            <div className="input-unit">
              <input
                id="es-hours"
                className="input"
                type="number"
                inputMode="decimal"
                min={0.25}
                max={12}
                step={0.25}
                value={hoursText}
                onChange={(e) => {
                  setHoursText(e.target.value);
                  setError(null);
                }}
              />
              <span className="unit-suffix">horas</span>
            </div>
          </div>
          <div className="field">
            <label htmlFor="es-cost">Costo de cancha</label>
            <div className="input-prefix">
              <span>S/</span>
              <input
                id="es-cost"
                className="input"
                inputMode="decimal"
                value={isFree ? '0.00' : costText}
                onChange={(e) => {
                  setCostText(e.target.value);
                  setError(null);
                }}
                placeholder="0.00"
                autoComplete="off"
                autoFocus={focusCost}
                disabled={isFree}
              />
            </div>
          </div>
        </div>

        <label className="check-row">
          <input
            type="checkbox"
            checked={isFree}
            onChange={(e) => setFreeToggle(e.target.checked)}
          />
          <span>Cancha gratuita (sin cobro de alquiler)</span>
        </label>

        {!isFree && parsedCost !== null && parsedCost !== session.courtCostCents && (
          <InlineNote tone="info">
            {responsibleCount > 0 ? (
              <>
                Con {responsibleCount} responsable{responsibleCount === 1 ? '' : 's'}, el aporte automático pasaría a{' '}
                <strong>{formatSoles(autoDueCents(parsedCost, responsibleCount))}</strong> (antes{' '}
                {formatSoles(autoDueCents(session.courtCostCents, responsibleCount))}). Los pagos ya registrados (
                {formatSoles(paidTotal)}) no se modifican: el sobrante o faltante frente al nuevo costo se refleja en Caja.
              </>
            ) : (
              <>Aún no hay responsables del alquiler; el aporte automático se calculará cuando agregues participantes.</>
            )}
          </InlineNote>
        )}

        {isFree && (
          <InlineNote tone="success">
            Jornada gratuita: no se calculan aportes de alquiler ni sobrantes automáticos. Si alguien entrega dinero
            voluntariamente, regístralo como ingreso manual en Caja.
          </InlineNote>
        )}

        <div className="field">
          <label htmlFor="es-notes">Observaciones de la sesión (opcional)</label>
          <textarea
            id="es-notes"
            className="input textarea"
            rows={3}
            maxLength={600}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ej.: cancha 2, pelota nueva, invitados…"
          />
        </div>

        {error && (
          <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
            <span>{error}</span>
          </InlineNote>
        )}
      </form>
    </Modal>
  );
}
