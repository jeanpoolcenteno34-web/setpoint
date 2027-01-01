/* ==========================================================================
   SetPoint — Motor de sincronización en la nube (Supabase) offline-first
   --------------------------------------------------------------------------
   Responsabilidades:
   - Crear/recrear el cliente de Supabase desde la configuración guardada.
   - Autenticación (correo + contraseña) y estado de sesión.
   - Push de la cola outbox con control optimista de versión y resolución
     automática de conflictos (merge.ts).
   - Pull incremental desde `sync_rows` con cursor `lastPullAt`.
   - Reintentos, red/visibilidad, intervalo de respaldo y estado observable
     mediante suscripción (useSyncExternalStore).
   ========================================================================== */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { db } from '../../db/db';
import type { Session, SyncEntityName, SyncQueueOp } from '../../domain/types';
import { getSettings, updateSettings } from '../settingsService';
import { newId } from '../common';
import { registerSyncHooks } from './hooks';
import { effectiveCloudConfig } from './config';
import { mergeEntity } from './merge';
import {
  enqueueUpsert,
  getOps,
  hasPending,
  markOpError,
  metaGet,
  metaSet,
  pendingCount,
  recordOpAttempt,
  removeOp,
  setCaptureEnabled,
  updateOpPayload,
  uuid,
  withRemoteApply,
} from './queue';

/* --------------------------------- Tipos --------------------------------- */

export type CloudPhase = 'unconfigured' | 'signed-out' | 'offline' | 'idle' | 'syncing' | 'error';

export interface CloudState {
  phase: CloudPhase;
  email: string | null;
  pending: number;
  lastSyncAt: string | null;
  lastError: string | null;
  conflictCount: number;
  online: boolean;
}

interface CloudRow {
  entity: string;
  entity_id: string;
  payload: unknown;
  deleted: boolean;
  version: number | string;
  device: string | null;
  updated_by: string | null;
  updated_at: string;
}

interface PushRpcResult {
  status: 'ok' | 'conflict';
  row: CloudRow;
}

/* ------------------------------ Constantes ------------------------------- */

const NETWORK_MESSAGE = 'Sin conexión. Los cambios se enviarán cuando vuelva Internet.';
const SYNC_INTERVAL_MS = 20_000;
const DEBOUNCE_MS = 1_500;
const PULL_LIMIT = 1_000;

const KNOWN_ENTITIES = new Set<string>(['player', 'venue', 'session', 'cashMovement']);

/** Tabla Dexie correspondiente a cada entidad sincronizada. */
const TABLES: Record<SyncEntityName, any> = {
  player: db.players,
  venue: db.venues,
  session: db.sessions,
  cashMovement: db.cashMovements,
};

function isKnownEntity(entity: string): entity is SyncEntityName {
  return KNOWN_ENTITIES.has(entity);
}

function versionKey(entity: string, entityId: string): string {
  return `ver:${entity}:${entityId}`;
}

function getOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

function isNetworkError(err: unknown): boolean {
  if (!getOnline()) return true;
  const e = err as { message?: string; name?: string } | null | undefined;
  const message = (e?.message ?? '').toLowerCase();
  return (
    message.includes('failed to fetch') ||
    message.includes('load failed') ||
    message.includes('networkerror') ||
    message.includes('network request failed') ||
    message.includes('timeout') ||
    message.includes('timed out') ||
    e?.name === 'TypeError'
  );
}

function syncErrorMessage(err: unknown): string {
  if (isNetworkError(err)) return NETWORK_MESSAGE;
  if (err && typeof err === 'object') {
    const maybeMessage = (err as { message?: unknown }).message;
    if (typeof maybeMessage === 'string' && maybeMessage.trim()) return maybeMessage;
  }
  if (err instanceof Error && err.message) return err.message;
  return 'Ocurrió un error inesperado al sincronizar. Se reintentará más tarde.';
}

function authErrorMessage(err: unknown): string {
  const e = err as { message?: string; status?: number; code?: string } | null | undefined;
  if (e?.status === 400 || e?.code === 'invalid_credentials') {
    return 'No se pudo iniciar sesión: correo o contraseña incorrectos.';
  }
  return e?.message || 'No se pudo iniciar sesión. Inténtalo de nuevo.';
}

/**
 * La clave que se pega en el frontend debe ser la pública (anon/publishable).
 * Si es un JWT de Supabase con role=service_role, se rechaza porque da acceso
 * total a la base y nunca debe vivir en un celular.
 */
function assertNotServiceRoleKey(key: string): void {
  const parts = key.split('.');
  if (parts.length !== 3) return; // claves nuevas sb_publishable_*: no son JWT
  try {
    const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(normalized)) as { role?: string };
    if (payload?.role === 'service_role') {
      throw new Error(
        'Esa es la clave secreta service_role. Usa únicamente la clave anon/publishable (pública) de Project Settings → API.'
      );
    }
  } catch (e) {
    if (e instanceof Error && e.message.includes('service_role')) throw e;
  }
}

/* --------------------------------- Motor --------------------------------- */

class CloudSyncEngine {
  private state: CloudState = {
    phase: 'unconfigured',
    email: null,
    pending: 0,
    lastSyncAt: null,
    lastError: null,
    conflictCount: 0,
    online: getOnline(),
  };

  private listeners = new Set<() => void>();
  private client: SupabaseClient | null = null;
  private bootPromise: Promise<void> | null = null;
  private deviceId = '';
  private cloudEnabled = true;

  private running = false;
  private runtimeStarted = false;
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private debounceId: ReturnType<typeof setTimeout> | null = null;
  private authUnsubscribe: (() => void) | null = null;

  constructor() {
    // Los hooks quedan registrados aunque el motor aún no haya hecho bootstrap;
    // la captura sigue desactivada hasta que exista una sesión configurada.
    try {
      registerSyncHooks();
    } catch {
      /* el registro nunca debe romper la carga de la app */
    }
  }

  /* --------------------------- Estado observable -------------------------- */

  getState(): CloudState {
    return this.state;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private setState(patch: Partial<CloudState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => {
      try {
        listener();
      } catch {
        /* un listener de UI roto no debe afectar al motor */
      }
    });
  }

  /* ------------------------------ Bootstrap ------------------------------- */

  /** Inicializa el motor una sola vez (idempotente ante StrictMode). */
  bootstrap(): Promise<void> {
    if (!this.bootPromise) {
      this.bootPromise = this.runBootstrap();
    }
    return this.bootPromise;
  }

  private async runBootstrap(): Promise<void> {
    try {
      registerSyncHooks();
      this.deviceId = await this.ensureDeviceId();

      const settings = await getSettings();
      this.cloudEnabled = settings.cloudEnabled !== false;

      const [savedSyncAt, savedConflicts, pending] = await Promise.all([
        metaGet('lastSyncAt'),
        metaGet('conflictCount'),
        pendingCount(),
      ]);

      this.setState({
        lastSyncAt: savedSyncAt,
        conflictCount: Number(savedConflicts ?? 0) || 0,
        pending,
        online: getOnline(),
      });

      const cfg = effectiveCloudConfig(settings);
      if (!cfg.url || !cfg.key) {
        this.setState({ phase: 'unconfigured' });
        return;
      }

      this.configureClient(cfg.url, cfg.key);
      this.listenAuthChanges();

      const sessionResult = await this.client!.auth.getSession();
      const session = sessionResult.data.session;
      this.setState({ email: session?.user?.email ?? null });

      if (session && this.cloudEnabled) {
        setCaptureEnabled(true);
        this.activateRuntime();
        void this.ensureUnsyncedDocuments()
          .catch(() => undefined)
          .then(() => this.syncNow());
      } else if (!session) {
        this.setState({ phase: 'signed-out' });
      } else {
        // Hay sesión pero la sincronización está desactivada en ajustes.
        this.setState({ phase: 'idle' });
      }
    } catch (err) {
      this.setState({ phase: 'error', lastError: syncErrorMessage(err) });
    }
  }

  private async ensureDeviceId(): Promise<string> {
    const existing = await metaGet('deviceId');
    if (existing) return existing;
    const generated = `dev_${uuid()}`;
    await metaSet('deviceId', generated);
    return generated;
  }

  private configureClient(url: string, anonKey: string): void {
    if (this.authUnsubscribe) {
      try {
        this.authUnsubscribe();
      } catch {
        /* noop */
      }
      this.authUnsubscribe = null;
    }
    this.client = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
  }

  private listenAuthChanges(): void {
    if (!this.client || this.authUnsubscribe) return;
    const { data } = this.client.auth.onAuthStateChange((event, session) => {
      const email = session?.user?.email ?? null;
      this.setState({ email });

      if (event === 'SIGNED_IN' && session) {
        void this.handleSignedIn(email);
      } else if (event === 'SIGNED_OUT') {
        this.setState({ phase: 'signed-out', email: null });
      }
    });
    this.authUnsubscribe = () => data.subscription.unsubscribe();
  }

  private async handleSignedIn(email: string | null): Promise<void> {
    if (email) {
      try {
        await updateSettings({ cloudEmail: email });
      } catch {
        /* guardar el correo es informativo; no bloquea la sync */
      }
    }
    if (this.cloudEnabled) {
      setCaptureEnabled(true);
      this.activateRuntime();
      void this.ensureUnsyncedDocuments()
        .catch(() => undefined)
        .then(() => this.scheduleSync(400));
    }
  }

  /**
   * Seguridad ante datos creados con la captura desactivada o antes de
   * configurar la nube: encola los documentos que aún no tienen versión
   * sincronizada conocida. La dedupe de la cola evita duplicados.
   */
  private async ensureUnsyncedDocuments(): Promise<void> {
    const metaRows = await db.syncMeta.toArray();
    const knownVersions = new Set(
      metaRows.filter((r) => r.key.startsWith('ver:')).map((r) => r.key)
    );
    const groups: Array<[SyncEntityName, Array<{ id: string }>]> = [
      ['player', await db.players.toArray()],
      ['venue', await db.venues.toArray()],
      ['session', await db.sessions.toArray()],
      ['cashMovement', await db.cashMovements.toArray()],
    ];
    let queued = 0;
    for (const [entity, docs] of groups) {
      for (const doc of docs) {
        if (!knownVersions.has(versionKey(entity, doc.id))) {
          await enqueueUpsert(entity, doc.id, doc);
          queued += 1;
        }
      }
    }
    if (queued > 0) this.setState({ pending: await pendingCount() });
  }

  /**
   * Deja constancia visible (Incidencias) de que una sesión se fusionó con
   * cambios remotos, pero solo cuando la otra copia aportaba registros nuevos
   * (así un reintento por respuesta perdida con datos idénticos no genera ruido).
   */
  private annotateSessionConflict(
    merged: unknown,
    origin: 'push' | 'pull',
    localBefore?: unknown
  ): unknown {
    if (!merged || typeof merged !== 'object') return merged;
    const session = merged as Session;
    if (!Array.isArray(session.incidents)) return merged;

    const before = (localBefore ?? {}) as Partial<Session>;
    const beforeIncidentIds = new Set((before.incidents ?? []).map((i) => i.id));
    const beforePlayerIds = new Set((before.participants ?? []).map((p) => p.playerId));
    const hasNewIncident = session.incidents.some((i) => !beforeIncidentIds.has(i.id));
    const hasNewParticipant = session.participants.some((p) => !beforePlayerIds.has(p.playerId));
    if (before && !hasNewIncident && !hasNewParticipant) return merged;

    const description =
      origin === 'push'
        ? 'Conflicto de sincronización resuelto: se combinaron los cambios de este dispositivo con los de otro, uniendo participantes, equipos, partidos, sets e incidencias por identificador.'
        : 'Se combinaron cambios remotos con cambios locales pendientes sin eliminar registros.';

    // Si el mismo conflicto se reprocesa por un reintento (p. ej. corte a
    // mitad del pull), no se duplica la nota en una ventana de 5 minutos.
    const nowMs = Date.now();
    const duplicated = session.incidents.some(
      (i) =>
        i.type === 'sync_conflict' &&
        i.description === description &&
        Number.isFinite(Date.parse(i.at)) &&
        Math.abs(nowMs - Date.parse(i.at)) < 5 * 60 * 1000
    );
    if (duplicated) return merged;

    const now = new Date(nowMs).toISOString();
    session.incidents.push({
      id: newId('inc_sync'),
      at: now,
      type: 'sync_conflict',
      description,
    });
    session.updatedAt = now;
    return session;
  }

  /* --------------------------- Ciclo de red/UI ---------------------------- */

  private activateRuntime(): void {
    if (this.runtimeStarted || typeof window === 'undefined') return;
    this.runtimeStarted = true;

    window.addEventListener('online', this.handleOnline);
    window.addEventListener('offline', this.handleOffline);
    document.addEventListener('visibilitychange', this.handleVisibility);

    this.intervalId = setInterval(() => {
      void this.syncNow().catch(() => undefined);
    }, SYNC_INTERVAL_MS);

    this.setState({ online: getOnline() });
  }

  private handleOnline = (): void => {
    this.setState({ online: true });
    this.scheduleSync(DEBOUNCE_MS);
  };

  private handleOffline = (): void => {
    this.setState({ online: false });
    if (!this.running && this.client && this.state.email) {
      this.setState({ phase: 'offline' });
    }
  };

  private handleVisibility = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      this.scheduleSync(DEBOUNCE_MS);
    }
  };

  /** Programa una sincronización con pequeño debounce (eventos de red/visibilidad). */
  private scheduleSync(delay = DEBOUNCE_MS): void {
    if (typeof window === 'undefined') return;
    if (this.debounceId != null) clearTimeout(this.debounceId);
    this.debounceId = setTimeout(() => {
      this.debounceId = null;
      void this.syncNow().catch(() => undefined);
    }, delay);
  }

  /** Libera listeners e intervalos (la app vive siempre, pero queda por si se requiere). */
  dispose(): void {
    if (this.intervalId != null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    if (this.debounceId != null) {
      clearTimeout(this.debounceId);
      this.debounceId = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
      window.removeEventListener('offline', this.handleOffline);
      document.removeEventListener('visibilitychange', this.handleVisibility);
    }
    if (this.authUnsubscribe) {
      try {
        this.authUnsubscribe();
      } catch {
        /* noop */
      }
      this.authUnsubscribe = null;
    }
    this.runtimeStarted = false;
    this.running = false;
  }

  /* ----------------------------- Configuración ---------------------------- */

  async saveConfig(url: string, anonKey: string): Promise<void> {
    const cleanUrl = url.trim().replace(/\/+$/, '');
    const cleanKey = anonKey.trim();

    if (!/^https:\/\/[^\s]+\.[^\s]{2,}$/i.test(cleanUrl)) {
      throw new Error(
        'La URL del proyecto debe empezar por https:// y tener el formato de Supabase (por ejemplo: https://xxxx.supabase.co).'
      );
    }
    if (cleanKey.length < 20) {
      throw new Error(
        'La clave anónima parece incompleta. Copia la clave "anon" / "public" completa desde Project Settings → API de Supabase.'
      );
    }
    assertNotServiceRoleKey(cleanKey);

    await updateSettings({ cloudUrl: cleanUrl, cloudAnonKey: cleanKey, cloudEnabled: true });
    this.cloudEnabled = true;

    this.deviceId = this.deviceId || (await this.ensureDeviceId());
    this.configureClient(cleanUrl, cleanKey);
    this.listenAuthChanges();

    const sessionResult = await this.client!.auth.getSession();
    const session = sessionResult.data.session;
    this.setState({ email: session?.user?.email ?? null, lastError: null });

    if (session) {
      setCaptureEnabled(true);
      this.activateRuntime();
      void this.syncNow().catch(() => undefined);
    } else {
      this.setState({ phase: 'signed-out' });
    }
  }

  /* ------------------------------ Autenticación --------------------------- */

  async signIn(email: string, password: string): Promise<void> {
    if (!this.client) {
      await this.bootstrap();
    }
    const client = this.client;
    if (!client) throw new Error('Primero guarda la URL y la clave anónima de Supabase.');

    const cleanEmail = email.trim();
    const { data, error } = await client.auth.signInWithPassword({ email: cleanEmail, password });
    if (error) throw new Error(authErrorMessage(error));

    const signedEmail = data.user?.email ?? cleanEmail;
    try {
      await updateSettings({ cloudEmail: signedEmail });
    } catch {
      /* el correo en ajustes es solo informativo */
    }

    this.cloudEnabled = true;
    this.setState({ email: signedEmail, phase: 'idle', lastError: null });
    setCaptureEnabled(true);
    this.activateRuntime();
    void this.ensureUnsyncedDocuments()
      .catch(() => undefined)
      .then(() => this.syncNow());
  }

  async signUp(email: string, password: string): Promise<{ needsConfirmation: boolean }> {
    if (!this.client) {
      await this.bootstrap();
    }
    const client = this.client;
    if (!client) throw new Error('Primero guarda la URL y la clave anónima de Supabase.');

    const { data, error } = await client.auth.signUp({ email: email.trim(), password });
    if (error) throw new Error(authErrorMessage(error));
    return { needsConfirmation: !data.session };
  }

  /** Cambia la contraseña de la cuenta con sesión iniciada (updateUser). */
  async changePassword(newPassword: string): Promise<void> {
    if (!this.client) {
      await this.bootstrap();
    }
    const client = this.client;
    if (!client) throw new Error('Primero inicia sesión.');
    if (!newPassword || newPassword.length < 6) {
      throw new Error('La contraseña debe tener al menos 6 caracteres.');
    }
    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error) {
      throw new Error('No se pudo cambiar la contraseña. Inténtalo de nuevo.');
    }
  }

  async signOut(): Promise<void> {
    if (this.client) {
      try {
        await this.client.auth.signOut();
      } catch {
        /* aunque el servidor falle, limpiamos la sesión local */
      }
    }
    try {
      await updateSettings({ cloudEmail: null });
    } catch {
      /* no crítico */
    }
    // No se tocan los datos locales ni la cola: los cambios pendientes se
    // conservan y se enviarán en la próxima sesión.
    this.setState({ phase: 'signed-out', email: null });
  }

  /* ----------------------------- Activación total ------------------------- */

  async setEnabled(on: boolean): Promise<void> {
    await updateSettings({ cloudEnabled: on });
    this.cloudEnabled = on;

    if (on) {
      setCaptureEnabled(true);
      await this.enqueueAllDocuments();
      this.activateRuntime();
      void this.syncNow().catch(() => undefined);
    } else {
      setCaptureEnabled(false);
    }
  }

  /** Carga inicial: encola todos los documentos existentes como upsert. */
  private async enqueueAllDocuments(): Promise<void> {
    const [players, venues, sessions, movements] = await Promise.all([
      db.players.toArray(),
      db.venues.toArray(),
      db.sessions.toArray(),
      db.cashMovements.toArray(),
    ]);

    for (const player of players) await enqueueUpsert('player', player.id, player);
    for (const venue of venues) await enqueueUpsert('venue', venue.id, venue);
    for (const session of sessions) await enqueueUpsert('session', session.id, session);
    for (const movement of movements) await enqueueUpsert('cashMovement', movement.id, movement);

    this.setState({ pending: await pendingCount() });
  }

  /* --------------------------------- Sync --------------------------------- */

  async syncNow(): Promise<void> {
    if (this.running) return;

    const client = this.client;
    if (!client) {
      this.setState({ phase: 'unconfigured' });
      return;
    }

    let hasSession = false;
    try {
      const sessionResult = await client.auth.getSession();
      hasSession = Boolean(sessionResult.data.session);
    } catch {
      hasSession = false;
    }

    if (!hasSession) {
      this.setState({ phase: 'signed-out', pending: await pendingCount().catch(() => 0) });
      return;
    }

    this.running = true;
    try {
      this.setState({ phase: 'syncing', lastError: null, pending: await pendingCount() });

      // 1) PUSH en orden de inserción.
      const ops = await getOps();
      for (const op of ops) {
        if (typeof op.localId !== 'number') continue;
        await this.pushOne(client, op);
      }

      // 2) PULL incremental.
      await this.pullAll(client);

      const syncedAt = new Date().toISOString();
      await metaSet('lastSyncAt', syncedAt).catch(() => undefined);
      const pending = await pendingCount();

      this.setState({
        phase: getOnline() ? 'idle' : 'offline',
        lastSyncAt: syncedAt,
        lastError: null,
        pending,
        online: getOnline(),
      });
    } catch (err) {
      const pending = await pendingCount().catch(() => 0);
      this.setState({
        phase: 'error',
        lastError: syncErrorMessage(err),
        pending,
        online: getOnline(),
      });
    } finally {
      this.running = false;
    }
  }

  /** Envía una operación y resuelve conflictos de versión. Lanza si hay error de red. */
  private async pushOne(client: SupabaseClient, op: SyncQueueOp): Promise<void> {
    const localId = op.localId as number;
    const vKey = versionKey(op.entity, op.entityId);
    const baseVersion = Number((await metaGet(vKey)) ?? 0) || 0;

    const args = {
      p_entity: op.entity,
      p_entity_id: op.entityId,
      p_payload: op.kind === 'upsert' ? op.payload ?? null : null,
      p_deleted: op.kind === 'delete',
      p_base_version: baseVersion,
      p_device: this.deviceId,
    };

    const response = await client.rpc('push_sync_row', args);
    if (response.error) {
      await recordOpAttempt(localId, response.error.message).catch(() => undefined);
      throw response.error;
    }

    const result = response.data as PushRpcResult | null;
    if (!result || (result.status !== 'ok' && result.status !== 'conflict') || !result.row) {
      throw new Error('El servidor devolvió una respuesta inválida al enviar los cambios.');
    }

    if (result.status === 'ok') {
      await metaSet(vKey, String(Number(result.row.version) || baseVersion + 1));
      await removeOp(localId);
      return;
    }

    // Conflicto de versión.
    const remoteRow = result.row;
    const remoteVersion = Number(remoteRow.version) || 0;

    if (op.kind === 'delete') {
      // Un borrado que choca con una actualización remota: gana la fila remota.
      await this.applyRemoteRow(remoteRow);
      await metaSet(vKey, String(remoteVersion));
      await removeOp(localId);
      await this.bumpConflictCount();
      return;
    }

    // Upsert en conflicto: fusionar y reintentar una sola vez.
    const merged = this.annotateSessionConflict(
      mergeEntity(op.entity, op.payload ?? {}, remoteRow.payload ?? {}),
      'push',
      op.payload
    );

    await withRemoteApply(async () => {
      await TABLES[op.entity].put(merged);
    });
    await updateOpPayload(localId, merged);
    await metaSet(vKey, String(remoteVersion));
    await this.bumpConflictCount();

    const retry = await client.rpc('push_sync_row', {
      ...args,
      p_payload: merged,
      p_base_version: remoteVersion,
    });

    if (retry.error) {
      await recordOpAttempt(localId, retry.error.message).catch(() => undefined);
      throw retry.error;
    }

    const retryResult = retry.data as PushRpcResult | null;
    if (retryResult?.status === 'ok' && retryResult.row) {
      await metaSet(vKey, String(Number(retryResult.row.version) || remoteVersion + 1));
      await removeOp(localId);
    } else {
      // Segundo conflicto (o respuesta inválida): no bloqueamos la cola.
      await markOpError(
        localId,
        'Conflicto no resuelto automáticamente. Se conserva el documento fusionado y se reintentará más tarde.'
      ).catch(() => undefined);
    }
  }

  /** Aplica una fila remota de borrado/escritura directa (sin merge). */
  private async applyRemoteRow(row: CloudRow): Promise<void> {
    if (!isKnownEntity(row.entity)) return;
    const table = TABLES[row.entity];
    if (row.deleted) {
      await withRemoteApply(() => table.delete(row.entity_id));
    } else {
      await withRemoteApply(() => table.put(row.payload));
    }
  }

  /** Descarga filas nuevas/modificadas y las integra con la cola local. */
  private async pullAll(client: SupabaseClient): Promise<void> {
    const since = await metaGet('lastPullAt');

    const query = client
      .from('sync_rows')
      .select('*')
      .order('updated_at', { ascending: true })
      .limit(PULL_LIMIT);

    const { data, error } = since ? await query.gt('updated_at', since) : await query;
    if (error) throw error;

    const rows = (Array.isArray(data) ? data : []) as CloudRow[];
    const pendingOps = await getOps();

    let maxTimestamp = since ? Date.parse(since) : 0;
    if (Number.isNaN(maxTimestamp)) maxTimestamp = 0;
    let maxIso: string | null = since;

    for (const row of rows) {
      if (!isKnownEntity(row.entity)) continue;

      const entity = row.entity;
      const table = TABLES[entity];
      const local = await table.get(row.entity_id);
      const pending = await hasPending(entity, row.entity_id);
      const rowVersion = Number(row.version) || 0;
      const vKey = versionKey(entity, row.entity_id);

      if (row.deleted) {
        if (pending) {
          // Hay cambios locales sobre ese id: se empujan después y deciden.
        } else {
          await withRemoteApply(() => table.delete(row.entity_id));
          await metaSet(vKey, String(rowVersion));
        }
      } else if (!local) {
        await withRemoteApply(() => table.put(row.payload));
        await metaSet(vKey, String(rowVersion));
      } else if (pending) {
        const merged = this.annotateSessionConflict(
          mergeEntity(entity, local, row.payload),
          'pull',
          local
        );
        await withRemoteApply(() => table.put(merged));

        for (const op of pendingOps) {
          if (
            op.entity === entity &&
            op.entityId === row.entity_id &&
            op.kind === 'upsert' &&
            typeof op.localId === 'number'
          ) {
            await updateOpPayload(op.localId, merged);
          }
        }

        await metaSet(vKey, String(rowVersion));
        await this.bumpConflictCount();
      } else {
        await withRemoteApply(() => table.put(row.payload));
        await metaSet(vKey, String(rowVersion));
      }

      const rowTime = Date.parse(row.updated_at);
      if (!Number.isNaN(rowTime) && rowTime >= maxTimestamp) {
        maxTimestamp = rowTime;
        maxIso = row.updated_at;
      }
    }

    if (maxIso) {
      await metaSet('lastPullAt', maxIso);
    }
  }

  private async bumpConflictCount(): Promise<void> {
    const next = this.state.conflictCount + 1;
    this.setState({ conflictCount: next });
    try {
      await metaSet('conflictCount', String(next));
    } catch {
      /* la métrica es informativa */
    }
  }
}

export const cloudSync = new CloudSyncEngine();
export default cloudSync;
