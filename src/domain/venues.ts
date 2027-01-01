import type { Venue } from './types';

/** Etiqueta corta del tipo de tarifa de un lugar. */
export function venuePricingLabel(venue: Pick<Venue, 'pricingMode' | 'hourlyRateCents' | 'fixedDurationMinutes' | 'fixedPriceCents'>): string {
  switch (venue.pricingMode) {
    case 'free':
      return 'Cancha gratuita';
    case 'hourly':
      return venue.hourlyRateCents ? `S/ ${(venue.hourlyRateCents / 100).toFixed(2)} por hora` : 'Tarifa por hora';
    case 'fixed': {
      const h = venue.fixedDurationMinutes ? venue.fixedDurationMinutes / 60 : 0;
      const dur = h >= 1 ? `${Number.isInteger(h) ? h : h.toFixed(1)} h` : `${venue.fixedDurationMinutes ?? 0} min`;
      return venue.fixedPriceCents ? `${dur} · S/ ${(venue.fixedPriceCents / 100).toFixed(2)}` : 'Precio por duración';
    }
    case 'custom':
    default:
      return 'Precio personalizado';
  }
}

/**
 * Sugiere el costo de una sesión según el lugar y la duración elegida.
 * Devuelve null cuando el lugar es de precio personalizado y no hay referencia.
 */
export function suggestVenueCostCents(
  venue: Venue | null | undefined,
  durationMinutes: number
): number | null {
  if (!venue) return null;
  if (venue.pricingMode === 'free') return 0;

  // Si hay un paquete que coincide exactamente con la duración, ese precio manda.
  const tier = venue.tiers.find((t) => t.durationMinutes === durationMinutes);
  if (tier) return tier.priceCents;

  if (venue.pricingMode === 'fixed') {
    if (venue.fixedPriceCents != null) return venue.fixedPriceCents;
    return null;
  }

  if (venue.pricingMode === 'hourly' && venue.hourlyRateCents != null) {
    return Math.round((venue.hourlyRateCents * durationMinutes) / 60);
  }

  return null;
}

/** Indica si un lugar tiene costo de alquiler (no es gratuito). */
export function venueIsFree(venue: Venue | null | undefined): boolean {
  return venue?.pricingMode === 'free';
}
