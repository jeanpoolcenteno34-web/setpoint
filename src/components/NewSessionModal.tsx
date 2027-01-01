import { CalendarDays, Clock, TriangleAlert, Users } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { minutesToHoursLabel, formatLongDate, todayStr } from '../domain/dates';
import { centsToInput, formatSoles, parseMoneyToCents } from '../domain/money';
import { suggestVenueCostCents } from '../domain/venues';
import type { Venue } from '../domain/types';
import { createSession } from '../services/sessionService';
import { useToast } from '../ui/feedback';
import { activeSessionOf, useSessions, useSettings, useVenues } from '../ui/hooks';
import { InlineNote } from '../ui/components';
import { Modal } from '../ui/Modal';
import { VenuePicker } from './VenuePicker';

export function NewSessionModal({
  open,
  onClose,
  initialDate,
}: {
  open: boolean;
  onClose: () => void;
  initialDate?: string;
}) {
  const navigate = useNavigate();
  const { success } = useToast();
  const settings = useSettings();
  const sessions = useSessions();
  const venues = useVenues();

  const hourlyRate = settings?.hourlyRateCents ?? 3000;
  const defaultDuration = settings?.defaultDurationMinutes ?? 120;

  const [date, setDate] = useState(todayStr());
  const [durationMinutes, setDurationMinutes] = useState(120);
  const [hoursText, setHoursText] = useState('2');
  const [costText, setCostText] = useState('60.00');
  const [venue, setVenue] = useState<Venue | null>(null);
  const [freeToggle, setFreeToggle] = useState(false);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const venueFree = venue?.pricingMode === 'free';
  const isFree = venueFree || freeToggle;

  useEffect(() => {
    if (!open) return;
    const d = initialDate || todayStr();
    setDate(d);
    setDurationMinutes(defaultDuration);
    setHoursText(String(defaultDuration / 60).replace('.', ','));
    setCostText(centsToInput(Math.round((hourlyRate * defaultDuration) / 60)));
    setVenue(null);
    setFreeToggle(false);
    setStartTime('');
    setEndTime('');
    setError(null);
    setBusy(false);
  }, [open, initialDate, defaultDuration, hourlyRate]);

  const active = useMemo(() => (sessions ? activeSessionOf(sessions) : null), [sessions]);
  const sameDay = useMemo(() => (sessions ?? []).filter((s) => s.date === date), [sessions, date]);

  const ratePerHour = venue?.pricingMode === 'hourly' && venue.hourlyRateCents ? venue.hourlyRateCents : hourlyRate;

  const suggestCost = (minutes: number, v: Venue | null, free: boolean): number => {
    if (free || v?.pricingMode === 'free') return 0;
    const suggested = suggestVenueCostCents(v, minutes);
    if (suggested !== null) return suggested;
    return Math.round((ratePerHour * minutes) / 60);
  };

  const quickRates = useMemo(
    () => [
      { minutes: 60, label: '1 hora' },
      { minutes: 120, label: '2 horas' },
    ],
    []
  );

  const applyDuration = (minutes: number) => {
    setDurationMinutes(minutes);
    setHoursText(String(minutes / 60).replace('.', ','));
    setCostText(centsToInput(suggestCost(minutes, venue, isFree)));
    setError(null);
  };

  const onHoursChange = (value: string) => {
    setHoursText(value);
    const normalized = value.replace(',', '.');
    const h = Number(normalized);
    if (normalized.trim() !== '' && Number.isFinite(h) && h >= 0.25 && h <= 12) {
      const mins = Math.round(h * 60);
      if (mins >= 15 && mins <= 720) {
        setDurationMinutes(mins);
        setCostText(centsToInput(suggestCost(mins, venue, isFree)));
      }
    }
    setError(null);
  };

  const handlePickVenue = (v: Venue | null) => {
    setVenue(v);
    if (v?.pricingMode === 'free') {
      setFreeToggle(false);
      setCostText('0.00');
    } else {
      setCostText(centsToInput(suggestCost(durationMinutes, v, freeToggle)));
    }
  };

  const toggleFree = (free: boolean) => {
    setFreeToggle(free);
    if (free) setCostText('0.00');
    else setCostText(centsToInput(suggestCost(durationMinutes, venue, false)));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!date) {
      setError('Selecciona una fecha para la sesión.');
      return;
    }
    const normalizedHours = hoursText.replace(',', '.');
    const h = Number(normalizedHours);
    if (!normalizedHours || !Number.isFinite(h) || h < 0.25 || h > 12) {
      setError('La duración debe ser entre 0.25 y 12 horas.');
      return;
    }
    const minutes = Math.round(h * 60);
    const costCents = isFree ? 0 : parseMoneyToCents(costText);
    if (costCents === null) {
      setError('Ingresa un costo de cancha válido (máximo 2 decimales).');
      return;
    }
    setBusy(true);
    try {
      const session = await createSession({
        date,
        durationMinutes: minutes,
        courtCostCents: costCents,
        venueId: venue?.id ?? null,
        venueName: venue?.name ?? null,
        rentalMode: isFree ? 'free' : 'paid',
        startTime: startTime || null,
        endTime: endTime || null,
      });
      success('Sesión creada. Ya puedes agregar participantes.');
      onClose();
      navigate(`/sesion/${session.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la sesión.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nueva jornada"
      subtitle="Una jornada por día y lugar. Puedes registrar varias el mismo día si juegan en sitios u horarios distintos."
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="submit" form="new-session-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Creando…' : 'Crear jornada'}
          </button>
        </>
      }
    >
      <form id="new-session-form" className="form-stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor="ns-date">
            <CalendarDays size={15} className="label-icon" /> Fecha
          </label>
          <input
            id="ns-date"
            className="input"
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setError(null);
            }}
            required
          />
        </div>

        <div className="field">
          <span className="field-label">Lugar / cancha (opcional)</span>
          <VenuePicker venues={venues} valueId={venue?.id ?? null} onPick={handlePickVenue} />
        </div>

        <div className="field">
          <span className="field-label">Horario (opcional)</span>
          <div className="time-row">
            <div className="time-field">
              <Clock size={14} aria-hidden="true" />
              <input
                className="input"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                aria-label="Hora de inicio (opcional)"
              />
            </div>
            <span className="time-sep">a</span>
            <div className="time-field">
              <Clock size={14} aria-hidden="true" />
              <input
                className="input"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                aria-label="Hora de finalización (opcional)"
              />
            </div>
          </div>
        </div>

        <div className="field">
          <span className="field-label">Duración de la cancha</span>
          <div className="quick-options">
            {quickRates.map((q) => (
              <button
                key={q.minutes}
                type="button"
                className={`quick-option${durationMinutes === q.minutes ? ' is-active' : ''}`}
                onClick={() => applyDuration(q.minutes)}
              >
                <strong>{q.label}</strong>
                <span>{formatSoles(suggestCost(q.minutes, venue, isFree))}</span>
              </button>
            ))}
          </div>
          <div className="input-unit">
            <input
              className="input"
              type="number"
              inputMode="decimal"
              min={0.25}
              max={12}
              step={0.25}
              value={hoursText}
              onChange={(e) => onHoursChange(e.target.value)}
              aria-label="Duración en horas"
            />
            <span className="unit-suffix">horas</span>
          </div>
        </div>

        <div className="field">
          <label className="check-row">
            <input type="checkbox" checked={isFree} onChange={(e) => toggleFree(e.target.checked)} />
            <span>Cancha gratuita (sin cobro de alquiler)</span>
          </label>
        </div>

        <div className="field">
          <label htmlFor="ns-cost">Costo de la cancha</label>
          <div className="input-prefix">
            <span>S/</span>
            <input
              id="ns-cost"
              className="input"
              inputMode="decimal"
              value={isFree ? '0.00' : costText}
              onChange={(e) => setCostText(e.target.value)}
              placeholder="0.00"
              autoComplete="off"
              disabled={isFree}
            />
          </div>
          <p className="field-hint">
            {isFree
              ? 'Jornada gratuita: no se pedirán aportes de alquiler ni se generarán sobrantes. Los aportes voluntarios se registran en Caja.'
              : venue?.pricingMode === 'hourly'
                ? `Calculado con la tarifa de ${formatSoles(venue.hourlyRateCents ?? ratePerHour)} por hora de «${venue.name}». Puedes editarlo.`
                : `Sugerido según tu tarifa de ${formatSoles(hourlyRate)} por hora. Puedes editarlo manualmente.`}
          </p>
        </div>

        {durationMinutes > 0 && (
          <p className="summary-line">
            {minutesToHoursLabel(durationMinutes)} · {isFree ? 'Cancha gratuita' : formatSoles(parseMoneyToCents(costText) ?? 0)}
          </p>
        )}

        {sameDay.length > 0 && (
          <InlineNote tone="info" icon={<Users size={18} />}>
            Ya {sameDay.length === 1 ? 'existe 1 jornada' : `existen ${sameDay.length} jornadas`} para el{' '}
            {formatLongDate(date)}
            {sameDay.length > 0 ? ':' : '.'}{' '}
            {sameDay.slice(0, 3).map((s, i) => (
              <span key={s.id}>
                {i > 0 && ' · '}
                <Link to={`/sesion/${s.id}`} onClick={onClose}>
                  {s.venueName ? s.venueName : 'Jornada'}
                  {s.startTime ? ` ${s.startTime}` : ''}
                </Link>
              </span>
            ))}
          </InlineNote>
        )}

        {active && active.date !== date && (
          <InlineNote tone="warning" icon={<TriangleAlert size={18} />}>
            Hay una sesión en curso del <strong>{formatLongDate(active.date)}</strong>. Al crear esta nueva se finalizará
            automáticamente; podrás consultarla o reabrirla después.
          </InlineNote>
        )}

        {error && (
          <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
            <span>{error}</span>
          </InlineNote>
        )}
      </form>
    </Modal>
  );
}
