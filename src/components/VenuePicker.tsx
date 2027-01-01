import { MapPin, Plus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { venuePricingLabel } from '../domain/venues';
import type { Venue, VenuePricingMode } from '../domain/types';
import { createVenue } from '../services/venueService';
import { useToast } from '../ui/feedback';

/**
 * Selector de lugar para una sesión. Permite dejarlo vacío (campo opcional),
 * elegir uno existente o crear un lugar nuevo sin salir del formulario.
 */
export function VenuePicker({
  venues,
  valueId,
  onPick,
  disabled,
}: {
  venues: Venue[] | undefined;
  valueId?: string | null;
  onPick: (venue: Venue | null) => void;
  disabled?: boolean;
}) {
  const { success, error: toastError } = useToast();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [mode, setMode] = useState<VenuePricingMode>('hourly');
  const [hourly, setHourly] = useState('30.00');
  const [fixedMinutes, setFixedMinutes] = useState('120');
  const [fixedPrice, setFixedPrice] = useState('60.00');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!creating) {
      setName('');
      setFormError(null);
    }
  }, [creating]);

  const selected = venues?.find((v) => v.id === valueId) ?? null;

  const handleSelect = (id: string) => {
    if (id === '__new__') {
      setCreating(true);
      return;
    }
    if (id === '') {
      onPick(null);
      return;
    }
    const v = venues?.find((x) => x.id === id) ?? null;
    onPick(v);
  };

  const submitNew = async () => {
    setFormError(null);
    const clean = name.trim();
    if (clean.length < 2) {
      setFormError('Escribe el nombre del lugar.');
      return;
    }
    const toCents = (text: string): number | null => {
      const normalized = text.replace(',', '.').trim();
      if (normalized === '') return 0;
      const n = Number(normalized);
      if (!Number.isFinite(n) || n < 0) return null;
      return Math.round(n * 100);
    };
    setSaving(true);
    try {
      const venue = await createVenue({
        name: clean,
        pricingMode: mode,
        hourlyRateCents: mode === 'hourly' ? toCents(hourly) : null,
        fixedDurationMinutes: mode === 'fixed' ? Number(fixedMinutes) || null : null,
        fixedPriceCents: mode === 'fixed' ? toCents(fixedPrice) : null,
      });
      success(`Lugar «${venue.name}» guardado.`);
      onPick(venue);
      setCreating(false);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'No se pudo guardar el lugar.');
      toastError('No se pudo guardar el lugar.');
    } finally {
      setSaving(false);
    }
  };

  if (creating) {
    return (
      <div className="venue-create">
        <div className="venue-create-head">
          <span className="field-label">Nuevo lugar</span>
          <button
            type="button"
            className="icon-btn"
            aria-label="Cancelar creación de lugar"
            onClick={() => setCreating(false)}
          >
            <X size={16} />
          </button>
        </div>
        <input
          className="input"
          placeholder="Ej.: San Luisito, Fonavi, Los Olivos…"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          autoComplete="off"
        />
        <select className="input" value={mode} onChange={(e) => setMode(e.target.value as VenuePricingMode)}>
          <option value="hourly">Tarifa por hora</option>
          <option value="fixed">Precio por duración (ej.: 2 h · S/ 60)</option>
          <option value="free">Cancha gratuita</option>
          <option value="custom">Precio personalizado (lo escribo en cada sesión)</option>
        </select>
        {mode === 'hourly' && (
          <div className="input-prefix">
            <span>S/</span>
            <input
              className="input"
              inputMode="decimal"
              placeholder="Tarifa por hora (30.00)"
              value={hourly}
              onChange={(e) => setHourly(e.target.value)}
            />
            <span className="unit-suffix">/ hora</span>
          </div>
        )}
        {mode === 'fixed' && (
          <div className="venue-fixed-row">
            <div className="input-unit">
              <input
                className="input"
                type="number"
                min={15}
                step={15}
                value={fixedMinutes}
                onChange={(e) => setFixedMinutes(e.target.value)}
                aria-label="Duración en minutos"
              />
              <span className="unit-suffix">min</span>
            </div>
            <div className="input-prefix">
              <span>S/</span>
              <input
                className="input"
                inputMode="decimal"
                placeholder="60.00"
                value={fixedPrice}
                onChange={(e) => setFixedPrice(e.target.value)}
                aria-label="Precio fijo"
              />
            </div>
          </div>
        )}
        {mode === 'free' && <p className="field-hint">Este lugar no cobra alquiler: sus sesiones se crearán con costo S/ 0.00.</p>}
        {mode === 'custom' && (
          <p className="field-hint">No se guarda una tarifa fija: el costo se escribe al crear cada sesión.</p>
        )}
        {formError && <p className="form-error">{formError}</p>}
        <button type="button" className="btn btn-secondary btn-sm" onClick={submitNew} disabled={saving}>
          <Plus size={15} /> {saving ? 'Guardando…' : 'Guardar lugar'}
        </button>
      </div>
    );
  }

  return (
    <div className="venue-picker">
      <div className="venue-select-wrap">
        <MapPin size={16} className="venue-select-icon" aria-hidden="true" />
        <select
          className="input venue-select"
          value={selected?.id ?? ''}
          onChange={(e) => handleSelect(e.target.value)}
          disabled={disabled}
          aria-label="Lugar de la sesión (opcional)"
        >
          <option value="">Sin lugar especificado (opcional)</option>
          {venues?.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name} · {venuePricingLabel(v)}
            </option>
          ))}
          <option value="__new__">＋ Agregar un lugar nuevo…</option>
        </select>
      </div>
      {selected && selected.pricingMode === 'free' && (
        <p className="field-hint venue-free-hint">Cancha gratuita: no se calcularán aportes de alquiler.</p>
      )}
    </div>
  );
}
