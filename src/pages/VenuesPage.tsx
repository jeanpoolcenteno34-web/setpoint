import { MapPin, Pencil, Plus, Trash2, TriangleAlert, Users } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Modal } from '../ui/Modal';
import { EmptyState, LoadingBlock } from '../ui/components';
import { useConfirm, useToast } from '../ui/feedback';
import { useSessions, useVenues } from '../ui/hooks';
import { centsToInput, formatSoles, parseMoneyToCents } from '../domain/money';
import { venuePricingLabel } from '../domain/venues';
import type { Venue, VenuePricingMode } from '../domain/types';
import { createVenue, deleteVenue, setVenueActive, updateVenue } from '../services/venueService';

interface VenueFormState {
  name: string;
  mode: VenuePricingMode;
  hourly: string;
  fixedMinutes: string;
  fixedPrice: string;
  note: string;
}

function initialForm(v?: Venue | null): VenueFormState {
  return {
    name: v?.name ?? '',
    mode: v?.pricingMode ?? 'hourly',
    hourly: v?.hourlyRateCents != null ? centsToInput(v.hourlyRateCents) : '30.00',
    fixedMinutes: v?.fixedDurationMinutes ? String(v.fixedDurationMinutes) : '120',
    fixedPrice: v?.fixedPriceCents != null ? centsToInput(v.fixedPriceCents) : '60.00',
    note: v?.note ?? '',
  };
}

function VenueFormModal({
  open,
  onClose,
  venue,
}: {
  open: boolean;
  onClose: () => void;
  venue: Venue | null;
}) {
  const { success, error: toastError } = useToast();
  const [form, setForm] = useState<VenueFormState>(initialForm(venue));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Reinicia el formulario cada vez que se abre.
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setForm(initialForm(venue));
      setError(null);
    }
  }

  const set = <K extends keyof VenueFormState>(key: K, value: VenueFormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const hourly = parseMoneyToCents(form.hourly);
    const fixedPrice = parseMoneyToCents(form.fixedPrice);
    const fixedMinutes = Number(form.fixedMinutes);
    if (form.name.trim().length < 2) {
      setError('Escribe el nombre del lugar (mínimo 2 caracteres).');
      return;
    }
    if (form.mode === 'hourly' && (hourly === null || hourly <= 0)) {
      setError('Indica una tarifa por hora válida.');
      return;
    }
    if (form.mode === 'fixed' && (!Number.isInteger(fixedMinutes) || fixedMinutes < 15)) {
      setError('La duración del precio fijo debe ser de al menos 15 minutos.');
      return;
    }
    if (form.mode === 'fixed' && fixedPrice === null) {
      setError('Indica un precio fijo válido (puede ser S/ 0.00).');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        pricingMode: form.mode,
        hourlyRateCents: form.mode === 'hourly' ? hourly : null,
        fixedDurationMinutes: form.mode === 'fixed' ? fixedMinutes : null,
        fixedPriceCents: form.mode === 'fixed' ? fixedPrice : null,
        note: form.note.trim() || undefined,
      };
      if (venue) {
        await updateVenue(venue.id, payload);
        success('Lugar actualizado.');
      } else {
        await createVenue(payload);
        success('Lugar creado.');
      }
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo guardar el lugar.';
      setError(msg);
      toastError(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={venue ? 'Editar lugar' : 'Nuevo lugar / cancha'}
      subtitle="Guarda sus tarifas para no escribirlas cada jornada. El costo siempre se puede ajustar en la sesión."
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="submit" form="venue-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Guardando…' : venue ? 'Guardar cambios' : 'Crear lugar'}
          </button>
        </>
      }
    >
      <form id="venue-form" className="form-stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor="vn-name">Nombre del lugar</label>
          <input
            id="vn-name"
            className="input"
            value={form.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder="Ej.: San Luisito, Fonavi, Los Olivos…"
            maxLength={60}
            autoComplete="off"
          />
        </div>
        <div className="field">
          <label htmlFor="vn-mode">Tipo de tarifa</label>
          <select id="vn-mode" className="input" value={form.mode} onChange={(e) => set('mode', e.target.value as VenuePricingMode)}>
            <option value="hourly">Por hora (ej.: S/ 30.00 por hora)</option>
            <option value="fixed">Precio por duración (ej.: 2 horas · S/ 60.00)</option>
            <option value="free">Cancha gratuita (S/ 0.00)</option>
            <option value="custom">Precio personalizado (lo escribo en cada sesión)</option>
          </select>
        </div>

        {form.mode === 'hourly' && (
          <div className="field">
            <label htmlFor="vn-hourly">Tarifa por hora</label>
            <div className="input-prefix">
              <span>S/</span>
              <input
                id="vn-hourly"
                className="input"
                inputMode="decimal"
                value={form.hourly}
                onChange={(e) => set('hourly', e.target.value)}
              />
              <span className="unit-suffix">/ hora</span>
            </div>
          </div>
        )}

        {form.mode === 'fixed' && (
          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="vn-min">Duración</label>
              <div className="input-unit">
                <input
                  id="vn-min"
                  className="input"
                  type="number"
                  min={15}
                  step={15}
                  value={form.fixedMinutes}
                  onChange={(e) => set('fixedMinutes', e.target.value)}
                />
                <span className="unit-suffix">min</span>
              </div>
            </div>
            <div className="field">
              <label htmlFor="vn-price">Precio</label>
              <div className="input-prefix">
                <span>S/</span>
                <input
                  id="vn-price"
                  className="input"
                  inputMode="decimal"
                  value={form.fixedPrice}
                  onChange={(e) => set('fixedPrice', e.target.value)}
                />
              </div>
            </div>
          </div>
        )}

        <div className="field">
          <label htmlFor="vn-note">Nota (opcional)</label>
          <input
            id="vn-note"
            className="input"
            value={form.note}
            onChange={(e) => set('note', e.target.value)}
            placeholder="Ej.: los miércoles hay descuento, la luz se paga aparte…"
            maxLength={140}
          />
        </div>

        {error && (
          <p className="form-error">
            <TriangleAlert size={15} /> {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

export function VenuesPage() {
  const venues = useVenues(true);
  const sessions = useSessions();
  const confirm = useConfirm();
  const { success, error: toastError } = useToast();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Venue | null>(null);
  const [showInactive, setShowInactive] = useState(true);

  const stats = useMemo(() => {
    const map = new Map<string, { count: number; lastDate: string | null; costCents: number }>();
    for (const s of sessions ?? []) {
      if (!s.venueId) continue;
      const cur = map.get(s.venueId) ?? { count: 0, lastDate: null, costCents: 0 };
      cur.count += 1;
      cur.costCents += s.courtCostCents;
      if (!cur.lastDate || s.date > cur.lastDate) cur.lastDate = s.date;
      map.set(s.venueId, cur);
    }
    return map;
  }, [sessions]);

  if (!venues || !sessions) return <LoadingBlock label="Cargando lugares…" />;

  const visible = venues.filter((v) => showInactive || v.active);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };
  const openEdit = (v: Venue) => {
    setEditing(v);
    setFormOpen(true);
  };

  const toggleActive = async (v: Venue) => {
    try {
      await setVenueActive(v.id, !v.active);
      success(v.active ? `«${v.name}» desactivado.` : `«${v.name}» reactivado.`);
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'No se pudo actualizar el lugar.');
    }
  };

  const remove = async (v: Venue) => {
    const used = stats.get(v.id)?.count ?? 0;
    if (used > 0) {
      toastError(`«${v.name}» tiene ${used} jornada(s) en el historial. Mejor desactívalo para conservar los datos.`);
      return;
    }
    const ok = await confirm({
      title: `¿Eliminar «${v.name}»?`,
      message: 'Este lugar aún no tiene jornadas asociadas. Se eliminará de forma permanente.',
      confirmLabel: 'Eliminar lugar',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteVenue(v.id);
      success('Lugar eliminado.');
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'No se pudo eliminar.');
    }
  };

  return (
    <div className="page venues-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">Multiubicación</span>
          <h1 className="page-title">Lugares y canchas</h1>
          <p className="page-subtitle">
            Jugamos en distintos sitios: guarda la tarifa de cada uno. El lugar es opcional en cada jornada y el costo
            siempre se puede editar.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <Plus size={17} /> Nuevo lugar
        </button>
      </header>

      {venues.some((v) => !v.active) && (
        <label className="check-row venues-toggle">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          <span>Mostrar lugares desactivados</span>
        </label>
      )}

      {visible.length === 0 ? (
        <EmptyState
          icon={<MapPin size={28} />}
          title="Aún no hay lugares registrados"
          text="Agrega San Luisito, Fonavi u otra cancha con su tarifa por hora, precio por duración o condición gratuita. También puedes crear el lugar al crear una jornada."
        >
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={17} /> Agregar primer lugar
          </button>
        </EmptyState>
      ) : (
        <div className="venue-grid">
          {visible.map((v) => {
            const st = stats.get(v.id);
            return (
              <article key={v.id} className={`card venue-card${v.active ? '' : ' is-inactive'}`}>
                <div className="venue-card-head">
                  <span className="venue-icon" aria-hidden="true">
                    <MapPin size={20} />
                  </span>
                  <div className="venue-title">
                    <h2>{v.name}</h2>
                    <span className="chip chip-info">{venuePricingLabel(v)}</span>
                    {!v.active && <span className="chip chip-neutral">Desactivado</span>}
                  </div>
                  <div className="venue-actions">
                    <button type="button" className="icon-btn" aria-label={`Editar ${v.name}`} onClick={() => openEdit(v)}>
                      <Pencil size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn-danger"
                      aria-label={`Eliminar ${v.name}`}
                      onClick={() => void remove(v)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
                {v.note && <p className="venue-note">{v.note}</p>}
                <div className="venue-stats">
                  <div>
                    <span className="eyebrow">Jornadas</span>
                    <strong>{st?.count ?? 0}</strong>
                  </div>
                  <div>
                    <span className="eyebrow">Última</span>
                    <strong>{st?.lastDate ? st.lastDate.split('-').reverse().join('/') : '—'}</strong>
                  </div>
                  <div>
                    <span className="eyebrow">Cancha histórica</span>
                    <strong>{formatSoles(st?.costCents ?? 0)}</strong>
                  </div>
                </div>
                <div className="venue-card-foot">
                  <Link to={`/historial?venue=${encodeURIComponent(v.id)}`} className="btn btn-secondary btn-sm">
                    <Users size={15} /> Ver jornadas
                  </Link>
                  <button type="button" className="link-btn" onClick={() => void toggleActive(v)}>
                    {v.active ? 'Desactivar' : 'Reactivar'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <VenueFormModal open={formOpen} onClose={() => setFormOpen(false)} venue={editing} />
    </div>
  );
}
