/* ==========================================================================
   SetPoint — Hooks de Dexie para encolar cambios automáticamente
   --------------------------------------------------------------------------
   Dexie 4 expone los eventos `creating`, `updating` y `deleting` (no existen
   los eventos 'put'/'delete' como tales). Aquí registramos la equivalencia:
   - put de un documento nuevo      -> creating
   - put de un documento existente  -> updating (+ onsuccess con el doc final)
   - delete                         -> deleting

   Los hooks solo encolan cuando `captureEnabled` está activo y el cambio no
   viene de un pull remoto (`isApplyingRemote`).

   Nota de implementación verificada contra Dexie 4.4.7: las transacciones
   que la app abre hoy solo incluyen su tabla de dominio, por lo que
   `tx.table('syncQueue')` rechaza con NotFound. Las funciones `...InTx`
   siguen siendo el camino correcto cuando la transacción incluye la cola
   (o en pruebas); si fallan, se usa un fallback que escribe en `syncQueue`
   en una transacción propia, fuera del contexto IDB del hook. La dedupe de
   `enqueueUpsert`/`enqueueDelete` colapsa las escrituras repetidas de la
   misma fila.
   ========================================================================== */

import { db } from '../../db/db';
import type { SyncEntityName } from '../../domain/types';
import {
  enqueueDelete,
  enqueueDeleteInTx,
  enqueueUpsert,
  enqueueUpsertInTx,
  isApplyingRemote,
  isCaptureEnabled,
} from './queue';

let hooksRegistered = false;

/**
 * Ejecuta la encoladora fuera de la zona/transacción actual de Dexie.
 * Importante: un `.catch` de promesa queda dentro de la PSD.trans de Dexie y
 * reutiliza la transacción del hook (que no incluye syncQueue); un
 * `setTimeout(..., 0)` sí escapa a una transacción nueva.
 */
function deferToOwnTransaction(job: () => Promise<void>): void {
  setTimeout(() => {
    void job().catch(() => {
      /* si IndexedDB no está disponible, el próximo guardado completo recupera */
    });
  }, 0);
}

/**
 * Intenta encolar dentro de la transacción del hook y, si esa transacción no
 * incluye `syncQueue`, encola en una transacción propia diferida. NO
 * devolvemos la promesa a Dexie: Dexie no espera promesas de los hooks y, en
 * el evento `updating`, el valor devuelto se mezcla con las modificaciones.
 */
function queueUpsert(tx: any, entity: SyncEntityName, entityId: string, payload: unknown): void {
  void enqueueUpsertInTx(tx, entity, entityId, payload).catch(() => {
    deferToOwnTransaction(() => enqueueUpsert(entity, entityId, payload));
  });
}

function queueDelete(tx: any, entity: SyncEntityName, entityId: string): void {
  void enqueueDeleteInTx(tx, entity, entityId).catch(() => {
    deferToOwnTransaction(() => enqueueDelete(entity, entityId));
  });
}

function shouldCapture(): boolean {
  return !isApplyingRemote() && isCaptureEnabled();
}

/**
 * Registra los hooks en las cuatro tablas sincronizadas. Es idempotente:
 * aunque se llame varias veces, el registro real ocurre una sola vez.
 */
export function registerSyncHooks(): void {
  if (hooksRegistered) return;
  hooksRegistered = true;

  const attach = (table: any, entity: SyncEntityName): void => {
    // ---- Escrituras (put): documento nuevo ----
    table.hook('creating', (primKey: unknown, obj: unknown, tx: any) => {
      if (!shouldCapture()) return undefined;
      queueUpsert(tx, entity, String(primKey), obj);
      return undefined;
    });

    // ---- Escrituras (put): documento existente ----
    // El `obj` que recibe el hook updating es el documento ANTERIOR; con
    // `this.onsuccess` Dexie entrega el documento final ya guardado.
    table.hook(
      'updating',
      function (this: any, _modifications: unknown, primKey: unknown, oldObj: unknown, tx: any) {
        if (!shouldCapture()) return undefined;
        const entityId = String(primKey);
        this.onsuccess = (finalObj: unknown) => {
          queueUpsert(tx, entity, entityId, finalObj ?? oldObj);
        };
        return undefined;
      }
    );

    // ---- Borrados ----
    table.hook('deleting', (primKey: unknown, _oldObj: unknown, tx: any) => {
      if (!shouldCapture()) return undefined;
      queueDelete(tx, entity, String(primKey));
      return undefined;
    });

    // ---- Nombres conceptuales 'put'/'delete' ----
    // Dexie 4 no tiene estos eventos (lanzan al suscribirse). Se registran de
    // forma defensiva por si una versión futura los incorpora; en la versión
    // instalada el try/catch los ignora y los eventos reales ya cubren todo.
    try {
      table.hook('put', (primKey: unknown, obj: unknown, tx: any) => {
        if (!shouldCapture()) return undefined;
        queueUpsert(tx, entity, String(primKey), obj);
        return undefined;
      });
    } catch {
      /* este Dexie solo soporta creating/updating/deleting */
    }

    try {
      // Firma conceptual del contrato: (primKey, tx). El evento real de
      // Dexie es 'deleting' y ya queda registrado arriba con (primKey, obj, tx).
      table.hook('delete', (primKey: unknown, tx: any) => {
        if (!shouldCapture()) return undefined;
        queueDelete(tx, entity, String(primKey));
        return undefined;
      });
    } catch {
      /* idem: el evento 'delete' no existe en Dexie 4 */
    }
  };

  attach(db.players, 'player');
  attach(db.venues, 'venue');
  attach(db.sessions, 'session');
  attach(db.cashMovements, 'cashMovement');
}
