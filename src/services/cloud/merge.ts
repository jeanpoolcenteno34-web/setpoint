/* ==========================================================================
   SetPoint — Fusión pura de conflictos de sincronización
   --------------------------------------------------------------------------
   Este módulo NO importa React, Dexie ni Supabase: solo transforma datos.
   Así se puede probar con facilidad y se puede usar tanto en el engine como
   en cualquier otro contexto.

   Regla general:
   - Documentos simples (player, venue, cashMovement): gana el documento
     con `updatedAt` más reciente (si falta, se usa `createdAt`); en empate
     gana la copia local.
   - Session: los campos escalares salen del documento padre más reciente,
     pero las colecciones anidadas se unen por clave para no perder registros
     creados en el otro celular.
   ========================================================================== */

import type { SyncEntityName } from '../../domain/types';

/** Documento con forma libre (los payloads remotos llegan como JSON). */
type AnyDoc = Record<string, any>;

function asObject(value: unknown): AnyDoc | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as AnyDoc) : null;
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

/**
 * Tiempo de referencia de un documento: `updatedAt` y, si no existe,
 * `createdAt`. Devuelve 0 si no hay fechas interpretables.
 */
export function timestampOf(doc: unknown): number {
  const d = asObject(doc);
  if (!d) return 0;
  const raw = typeof d.updatedAt === 'string' ? d.updatedAt : typeof d.createdAt === 'string' ? d.createdAt : null;
  if (!raw) return 0;
  const t = Date.parse(raw);
  return Number.isNaN(t) ? 0 : t;
}

function isoReferenceOf(doc: unknown): string | undefined {
  const d = asObject(doc);
  if (!d) return undefined;
  if (typeof d.updatedAt === 'string') return d.updatedAt;
  if (typeof d.createdAt === 'string') return d.createdAt;
  return undefined;
}

/** Gana el documento más reciente; en empate gana `local`. */
export function pickNewerDoc<T>(local: T, remote: T): T {
  return timestampOf(remote) > timestampOf(local) ? remote : local;
}

/**
 * Une dos listas por una clave arbitraria.
 * - Conserva el orden de la lista local y agrega los elementos remotos nuevos.
 * - Para claves repetidas usa `pickSame(local, remote)`.
 */
export function unionByKey<T>(
  a: readonly T[] | null | undefined,
  b: readonly T[] | null | undefined,
  keyOf: (item: T) => string,
  pickSame: (localItem: T, remoteItem: T) => T
): T[] {
  const listA = asArray<T>(a);
  const listB = asArray<T>(b);
  const indexByKey = new Map<string, number>();
  const out: T[] = [];

  for (const item of listA) {
    const key = keyOf(item);
    indexByKey.set(key, out.length);
    out.push(item);
  }

  for (const remoteItem of listB) {
    const key = keyOf(remoteItem);
    const position = indexByKey.get(key);
    if (position === undefined) {
      indexByKey.set(key, out.length);
      out.push(remoteItem);
    } else {
      out[position] = pickSame(out[position], remoteItem);
    }
  }

  return out;
}

/** Versión de `unionByKey` para elementos con campo `id`. */
export function unionById<T extends { id: string }>(
  a: readonly T[] | null | undefined,
  b: readonly T[] | null | undefined,
  pickSame: (x: T, y: T) => T
): T[] {
  return unionByKey(a, b, (item) => item.id, pickSame);
}

/**
 * Tiempo efectivo de un hijo:
 * 1) su propio `updatedAt` si existe y es válido;
 * 2) la fecha de referencia del padre del que viene la copia.
 */
function childTime(item: unknown, parentIso: string | undefined): number {
  const d = asObject(item);
  if (d && typeof d.updatedAt === 'string') {
    const own = Date.parse(d.updatedAt);
    if (!Number.isNaN(own)) return own;
  }
  if (parentIso) {
    const parent = Date.parse(parentIso);
    if (!Number.isNaN(parent)) return parent;
  }
  return 0;
}

/** Elige la versión más reciente de un hijo; en empate gana la local. */
function pickChild<T>(localItem: T, remoteItem: T, localParentIso?: string, remoteParentIso?: string): T {
  const localTime = childTime(localItem, localParentIso);
  const remoteTime = childTime(remoteItem, remoteParentIso);
  return remoteTime > localTime ? remoteItem : localItem;
}

/** Devuelve el ISO mayor; en empate gana el ISO local (a). */
function maxIso(localIso: unknown, remoteIso: unknown): string | null {
  const a = typeof localIso === 'string' ? Date.parse(localIso) : Number.NaN;
  const b = typeof remoteIso === 'string' ? Date.parse(remoteIso) : Number.NaN;
  if (Number.isNaN(a) && Number.isNaN(b)) return null;
  if (Number.isNaN(a)) return remoteIso as string;
  if (Number.isNaN(b)) return localIso as string;
  return b > a ? (remoteIso as string) : (localIso as string);
}

/* ------------------------------ Sets y cambios ----------------------------- */

function mergeSet(localSet: any, remoteSet: any, localMatchIso?: string, remoteMatchIso?: string): any {
  // MatchSet no tiene updatedAt propio: se usa la fecha del match de origen.
  const base = pickChild(localSet, remoteSet, localMatchIso, remoteMatchIso);
  const localSetIso =
    localSet && typeof localSet.updatedAt === 'string' ? localSet.updatedAt : localMatchIso;
  const remoteSetIso =
    remoteSet && typeof remoteSet.updatedAt === 'string' ? remoteSet.updatedAt : remoteMatchIso;

  const substitutions = unionById(
    localSet?.substitutions,
    remoteSet?.substitutions,
    (ls: any, rs: any) => pickChild(ls, rs, localSetIso, remoteSetIso)
  );

  return { ...(base as AnyDoc), substitutions };
}

function ensureSetShape(set: any): any {
  const safe = asObject(set) ?? {};
  return {
    ...safe,
    substitutions: asArray(safe.substitutions).map((sub) => (asObject(sub) ? sub : {})),
  };
}

function mergeMatch(localMatch: any, remoteMatch: any, localSessionIso?: string, remoteSessionIso?: string): any {
  // Match sí tiene updatedAt propio; pickChild lo aprovecha.
  const base = pickChild(localMatch, remoteMatch, localSessionIso, remoteSessionIso);

  const localMatchIso =
    localMatch && typeof localMatch.updatedAt === 'string' ? localMatch.updatedAt : localSessionIso;
  const remoteMatchIso =
    remoteMatch && typeof remoteMatch.updatedAt === 'string' ? remoteMatch.updatedAt : remoteSessionIso;

  const sets = unionById(localMatch?.sets, remoteMatch?.sets, (ls: any, rs: any) =>
    mergeSet(ls, rs, localMatchIso, remoteMatchIso)
  ).map(ensureSetShape);

  return { ...(base as AnyDoc), sets };
}

function ensureMatchShape(match: any): any {
  const safe = asObject(match) ?? {};
  return {
    ...safe,
    sets: asArray(safe.sets).map(ensureSetShape),
  };
}

/* --------------------------------- Session -------------------------------- */

/**
 * Fusiona dos documentos Session (local y remoto) sin perder participantes,
 * equipos, partidos, sets, sustituciones ni incidencias.
 */
export function mergeSessions(localInput: unknown, remoteInput: unknown): any {
  const local = asObject(localInput) ?? {};
  const remote = asObject(remoteInput) ?? {};

  const localTime = timestampOf(local);
  const remoteTime = timestampOf(remote);
  const localWinsParent = localTime >= remoteTime;
  const winner = localWinsParent ? local : remote;
  const loser = localWinsParent ? remote : local;

  const localParentIso = isoReferenceOf(local);
  const remoteParentIso = isoReferenceOf(remote);

  // Participantes: su clave natural es playerId (no id).
  const participants = unionByKey(
    local.participants,
    remote.participants,
    (p: any) => String(p?.playerId ?? ''),
    (lp: any, rp: any) => pickChild(lp, rp, localParentIso, remoteParentIso)
  );

  const teams = unionById(local.teams, remote.teams, (lt: any, rt: any) =>
    pickChild(lt, rt, localParentIso, remoteParentIso)
  );

  const incidents = unionById(local.incidents, remote.incidents, (li: any, ri: any) =>
    pickChild(li, ri, localParentIso, remoteParentIso)
  );

  const matches = unionById(local.matches, remote.matches, (lm: any, rm: any) =>
    mergeMatch(lm, rm, localParentIso, remoteParentIso)
  ).map(ensureMatchShape);

  const merged: AnyDoc = {
    // Primero el perdedor y encima el ganador: los escalares del padre más
    // reciente mandan, pero no se pierde ningún campo que falte en el ganador.
    ...loser,
    ...winner,
    participants,
    teams,
    matches,
    incidents,
    // La identidad y la fecha de la jornada nunca se mezclan: son las locales.
    id: typeof local.id === 'string' && local.id ? local.id : winner.id,
    date: typeof local.date === 'string' && local.date ? local.date : winner.date,
    updatedAt:
      maxIso(local.updatedAt, remote.updatedAt) ??
      (typeof winner.updatedAt === 'string' ? winner.updatedAt : new Date().toISOString()),
  };

  // Garantía de forma mínima para que el resultado sea utilizable como Session.
  merged.participants = asArray(merged.participants);
  merged.teams = asArray(merged.teams);
  merged.matches = asArray(merged.matches);
  merged.incidents = asArray(merged.incidents);
  if (typeof merged.courtCostCents !== 'number') merged.courtCostCents = 0;
  if (typeof merged.durationMinutes !== 'number') merged.durationMinutes = 0;
  if (typeof merged.pointsWin !== 'number') merged.pointsWin = 3;
  if (typeof merged.pointsDraw !== 'number') merged.pointsDraw = 1;
  if (typeof merged.pointsLoss !== 'number') merged.pointsLoss = 0;

  return merged;
}

/* ------------------------------ Punto de entrada -------------------------- */

/**
 * Fusiona una entidad cualquiera según su tipo.
 *
 * - `session`: merge estructural por colecciones anidadas.
 * - `player`, `venue`, `cashMovement`: documento completo más reciente.
 *   En caja, las transferencias y movimientos automáticos no se editan:
 *   reemplazar el documento completo por el más nuevo evita mezclar las dos
 *   filas de una transferencia o romper `sourceKey`/`transferGroupId`.
 */
export function mergeEntity(entity: SyncEntityName, local: unknown, remote: unknown): any {
  if (local == null && remote == null) return {};
  if (local == null) return remote;
  if (remote == null) return local;

  if (entity === 'session') {
    return mergeSessions(local, remote);
  }

  return pickNewerDoc(local, remote);
}
