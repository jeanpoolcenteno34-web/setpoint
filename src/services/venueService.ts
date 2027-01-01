import { db } from '../db/db';
import { cleanName, normalizeName } from '../domain/names';
import type { Venue, VenueRateTier } from '../domain/types';
import { assert, newId, nowIso } from './common';

export interface VenueInput {
  name: string;
  pricingMode: Venue['pricingMode'];
  hourlyRateCents?: number | null;
  fixedDurationMinutes?: number | null;
  fixedPriceCents?: number | null;
  tiers?: VenueRateTier[];
  note?: string;
}

export function validateVenueInput(input: VenueInput): string {
  const name = cleanName(input.name).toUpperCase();
  assert(name.length >= 2, 'Escribe el nombre del lugar (mínimo 2 caracteres).');
  assert(name.length <= 60, 'El nombre del lugar no puede superar los 60 caracteres.');
  if (input.pricingMode === 'hourly') {
    assert(
      input.hourlyRateCents != null && Number.isInteger(input.hourlyRateCents) && input.hourlyRateCents > 0,
      'Indica la tarifa por hora (mayor a S/ 0.00).'
    );
  }
  if (input.pricingMode === 'fixed') {
    assert(
      input.fixedDurationMinutes != null && input.fixedDurationMinutes >= 15,
      'Indica la duración del precio fijo (mínimo 15 minutos).'
    );
    assert(
      input.fixedPriceCents != null && Number.isInteger(input.fixedPriceCents) && input.fixedPriceCents >= 0,
      'Indica el precio fijo (puede ser S/ 0.00).'
    );
  }
  return name;
}

function normalizeTiers(tiers: VenueRateTier[] | undefined): VenueRateTier[] {
  if (!Array.isArray(tiers)) return [];
  const seen = new Set<number>();
  const out: VenueRateTier[] = [];
  for (const t of tiers) {
    if (!t || !Number.isInteger(t.durationMinutes) || t.durationMinutes < 15) continue;
    if (!Number.isInteger(t.priceCents) || t.priceCents < 0) continue;
    if (seen.has(t.durationMinutes)) continue;
    seen.add(t.durationMinutes);
    out.push({
      id: t.id || newId('vtier'),
      durationMinutes: t.durationMinutes,
      priceCents: t.priceCents,
      label: t.label?.trim() || undefined,
    });
  }
  return out.sort((a, b) => a.durationMinutes - b.durationMinutes);
}

export async function listVenues(includeInactive = true): Promise<Venue[]> {
  const all = await db.venues.toArray();
  return all
    .filter((v) => includeInactive || v.active)
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

export async function createVenue(input: VenueInput): Promise<Venue> {
  const name = validateVenueInput(input);
  return db.transaction('rw', db.venues, async () => {
    const norm = normalizeName(name);
    const dup = await db.venues.where('normName').equals(norm).first();
    assert(!dup, `Ya existe un lugar llamado «${name}».`);
    const venue: Venue = {
      id: newId('ven'),
      name,
      normName: norm,
      pricingMode: input.pricingMode,
      hourlyRateCents: input.pricingMode === 'hourly' ? input.hourlyRateCents ?? null : null,
      fixedDurationMinutes: input.pricingMode === 'fixed' ? input.fixedDurationMinutes ?? null : null,
      fixedPriceCents: input.pricingMode === 'fixed' ? input.fixedPriceCents ?? null : null,
      tiers: normalizeTiers(input.tiers),
      note: input.note?.trim() || undefined,
      active: true,
      createdAt: nowIso(),
    };
    await db.venues.add(venue);
    return venue;
  });
}

export async function updateVenue(id: string, patch: Partial<VenueInput>): Promise<Venue> {
  return db.transaction('rw', db.venues, async () => {
    const venue = await db.venues.get(id);
    assert(venue, 'Lugar no encontrado.');
    const merged: VenueInput = {
      name: patch.name ?? venue.name,
      pricingMode: patch.pricingMode ?? venue.pricingMode,
      hourlyRateCents: patch.hourlyRateCents !== undefined ? patch.hourlyRateCents : venue.hourlyRateCents,
      fixedDurationMinutes:
        patch.fixedDurationMinutes !== undefined ? patch.fixedDurationMinutes : venue.fixedDurationMinutes,
      fixedPriceCents: patch.fixedPriceCents !== undefined ? patch.fixedPriceCents : venue.fixedPriceCents,
      tiers: patch.tiers ?? venue.tiers,
      note: patch.note !== undefined ? patch.note : venue.note,
    };
    const name = validateVenueInput(merged);
    const norm = normalizeName(name);
    const dup = await db.venues.where('normName').equals(norm).first();
    assert(!dup || dup.id === id, `Ya existe otro lugar llamado «${name}».`);

    venue.name = name;
    venue.normName = norm;
    venue.pricingMode = merged.pricingMode;
    venue.hourlyRateCents = merged.pricingMode === 'hourly' ? merged.hourlyRateCents ?? null : null;
    venue.fixedDurationMinutes = merged.pricingMode === 'fixed' ? merged.fixedDurationMinutes ?? null : null;
    venue.fixedPriceCents = merged.pricingMode === 'fixed' ? merged.fixedPriceCents ?? null : null;
    venue.tiers = normalizeTiers(merged.tiers);
    venue.note = merged.note?.trim() || undefined;
    venue.updatedAt = nowIso();
    await db.venues.put(venue);
    return venue;
  });
}

/** Desactiva el lugar (no se borra: el historial conserva su nombre). */
export async function setVenueActive(id: string, active: boolean): Promise<void> {
  await db.transaction('rw', db.venues, async () => {
    const venue = await db.venues.get(id);
    assert(venue, 'Lugar no encontrado.');
    venue.active = active;
    venue.updatedAt = nowIso();
    await db.venues.put(venue);
  });
}

export async function deleteVenue(id: string): Promise<{ inUse: number }> {
  return db.transaction('rw', db.venues, db.sessions, async () => {
    const inUse = await db.sessions.filter((s) => s.venueId === id).count();
    assert(inUse === 0, `Este lugar tiene ${inUse} jornada(s) en el historial. En lugar de borrarlo, desactívalo.`);
    await db.venues.delete(id);
    return { inUse: 0 };
  });
}
