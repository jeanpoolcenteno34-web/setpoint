/* ==========================================================================
   SetPoint — Cola outbox de sincronización (Dexie/IndexedDB)
   --------------------------------------------------------------------------
   - Los cambios locales se guardan como operaciones (upsert/delete) en
     `db.syncQueue` y el engine las envía a Supabase en orden.
   - `captureEnabled` permite activar/desactivar la captura automática.
   - `applyingRemoteDepth` marca las escrituras que vienen del pull remoto
     para que los hooks NO las vuelvan a encolar (evita bucles).
   ========================================================================== */

import { db } from '../../db/db';
import type { SyncEntityName, SyncQueueOp } from '../../domain/types';

/* --------------------------- Estado de captura ---------------------------- */

let captureEnabled = false;

/** Activa o desactiva la captura automática de cambios (hooks de Dexie). */
export function setCaptureEnabled(on: boolean): void {
  captureEnabled = on;
}

/** Indica si los hooks deben encolar los cambios locales. */
export function isCaptureEnabled(): boolean {
  return captureEnabled;
}

/* --------------------- Bandera de aplicación remota ---------------------- */

let applyingRemoteDepth = 0;

/** True mientras se están aplicando a IndexedDB filas llegadas de la nube. */
export function isApplyingRemote(): boolean {
  return applyingRemoteDepth > 0;
}

/**
 * Ejecuta `fn` marcando sus escrituras como origen remoto. Es reentrante:
 * varios pulls/merges anidados mantienen el contador correcto.
 */
export async function withRemoteApply<T>(fn: () => Promise<T>): Promise<T> {
  applyingRemoteDepth += 1;
  try {
    return await fn();
  } finally {
    applyingRemoteDepth -= 1;
  }
}

/* ------------------------------- Utilidades ------------------------------ */

/** UUID v4 con fallback para contextos no seguros (http en la LAN del celular). */
export function uuid(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // crypto.randomUUID puede no estar disponible fuera de https/localhost.
  }
  const bytes = new Uint8Array(16);
  try {
    crypto.getRandomValues(bytes);
  } catch {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'));
  return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex
    .slice(8, 10)
    .join('')}-${hex.slice(10, 16).join('')}`;
}

function buildOp(
  entity: SyncEntityName,
  entityId: string,
  kind: SyncQueueOp['kind'],
  payload?: unknown
): SyncQueueOp {
  return {
    opId: uuid(),
    entity,
    entityId,
    kind,
    ...(kind === 'upsert' ? { payload: payload ?? null } : {}),
    createdAt: new Date().toISOString(),
    attempts: 0,
    lastError: null,
  };
}

async function deleteOps(ops: SyncQueueOp[]): Promise<void> {
  const ids = ops
    .map((op) => op.localId)
    .filter((localId): localId is number => typeof localId === 'number');
  if (ids.length > 0) await db.syncQueue.bulkDelete(ids);
}

/* --------------------- Encolado fuera de transacción ---------------------- */

/**
 * Encola un upsert desde fuera de los hooks (carga inicial, reintento
 * manual, etc.). Elimina operaciones previas de la misma entidad+id para
 * conservar solo la intención más reciente.
 */
export async function enqueueUpsert(
  entity: SyncEntityName,
  entityId: string,
  payload: unknown
): Promise<void> {
  const previous = await db.syncQueue.filter((op) => op.entity === entity && op.entityId === entityId).toArray();
  await deleteOps(previous);
  await db.syncQueue.add(buildOp(entity, entityId, 'upsert', payload));
}

/** Encola un borrado fuera de los hooks, con la misma dedupe por entidad+id. */
export async function enqueueDelete(entity: SyncEntityName, entityId: string): Promise<void> {
  const previous = await db.syncQueue.filter((op) => op.entity === entity && op.entityId === entityId).toArray();
  await deleteOps(previous);
  await db.syncQueue.add(buildOp(entity, entityId, 'delete'));
}

/* ------------------- Encolado dentro de una transacción ------------------- */
/*
 * Estas versiones usan la MISMA transacción Dexie del hook (`tx`) para que,
 * cuando la transacción incluya la tabla syncQueue, la operación de cola sea
 * atómica con la escritura del documento. Los hooks de la app normalmente
 * abren transacciones de una sola tabla; en ese caso `tx.table('syncQueue')`
 * rechaza con NotFound y hooks.ts aplica un fallback diferido.
 */

export async function enqueueUpsertInTx(
  tx: any,
  entity: SyncEntityName,
  entityId: string,
  payload: unknown
): Promise<void> {
  const queueTable = tx.table('syncQueue');
  const previous: SyncQueueOp[] = await queueTable
    .filter((op: SyncQueueOp) => op.entity === entity && op.entityId === entityId)
    .toArray();
  for (const op of previous) {
    if (typeof op.localId === 'number') await queueTable.delete(op.localId);
  }
  await queueTable.add(buildOp(entity, entityId, 'upsert', payload));
}

export async function enqueueDeleteInTx(tx: any, entity: SyncEntityName, entityId: string): Promise<void> {
  const queueTable = tx.table('syncQueue');
  const previous: SyncQueueOp[] = await queueTable
    .filter((op: SyncQueueOp) => op.entity === entity && op.entityId === entityId)
    .toArray();
  for (const op of previous) {
    if (typeof op.localId === 'number') await queueTable.delete(op.localId);
  }
  await queueTable.add(buildOp(entity, entityId, 'delete'));
}

/* ------------------------------ Lectura/cola ------------------------------ */

/** Número de operaciones pendientes en la cola. */
export async function pendingCount(): Promise<number> {
  return db.syncQueue.count();
}

/** Todas las operaciones ordenadas por orden de inserción (localId). */
export async function getOps(): Promise<SyncQueueOp[]> {
  return db.syncQueue.orderBy('localId').toArray();
}

/** Elimina una operación de la cola (normalmente porque ya se envió bien). */
export async function removeOp(localId: number): Promise<void> {
  await db.syncQueue.delete(localId);
}

/** Reemplaza el payload de una operación (tras fusionar un conflicto). */
export async function updateOpPayload(localId: number, payload: unknown): Promise<void> {
  await db.syncQueue.update(localId, { payload });
}

/** Incrementa los intentos y guarda el último error de envío. */
export async function recordOpAttempt(localId: number, errorMessage: string): Promise<void> {
  const op = await db.syncQueue.get(localId);
  if (!op) return;
  await db.syncQueue.update(localId, {
    attempts: (op.attempts ?? 0) + 1,
    lastError: errorMessage,
  });
}

/** Guarda un error en una operación sin incrementar el contador de intentos. */
export async function markOpError(localId: number, errorMessage: string): Promise<void> {
  await db.syncQueue.update(localId, { lastError: errorMessage });
}

/** ¿Existe ya una operación pendiente para esa entidad+id? */
export async function hasPending(entity: SyncEntityName, entityId: string): Promise<boolean> {
  const count = await db.syncQueue
    .filter((op) => op.entity === entity && op.entityId === entityId)
    .count();
  return count > 0;
}

/* --------------------------- Metadatos (syncMeta) ------------------------- */

export async function metaGet(key: string): Promise<string | null> {
  const row = await db.syncMeta.get(key);
  return row?.value ?? null;
}

export async function metaSet(key: string, value: string): Promise<void> {
  await db.syncMeta.put({ key, value });
}
