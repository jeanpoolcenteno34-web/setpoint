import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../db/db';
import type { Session } from '../../domain/types';
import { resetAllData } from '../backupService';
import { addExistingParticipants } from '../participantService';
import { createPlayer } from '../playerService';
import { createSession } from '../sessionService';
import { enqueueUpsert, metaSet, pendingCount } from './queue';
import { cloudSync } from './engine';

vi.mock('@supabase/supabase-js', () => ({
  createClient: (...args: unknown[]) => (globalThis as any).__sbCreate(...args),
}));

/* ------------------------- Nube Supabase simulada ------------------------- */
/* Implementa la misma semántica que supabase/schema.sql: fila por
   (entity, entity_id), versión optimista y pull por updated_at. */

interface CloudState {
  authed: boolean;
  failEntity: string | null;
  failOnce: boolean;
}

function makeFakeSupabase(state: CloudState) {
  const cloud = new Map<string, any>();

  const row = (entity: string, entityId: string, version: number, args: any, ts: string) => ({
    entity,
    entity_id: entityId,
    payload: args.p_payload ?? null,
    deleted: Boolean(args.p_deleted),
    version,
    device: args.p_device ?? 'dev_test',
    updated_by: 'user_test',
    updated_at: ts,
  });

  const client: any = {
    auth: {
      getSession: vi.fn(async () =>
        state.authed ? { data: { session: { user: { email: 'a@b.c' } } }, error: null } : { data: { session: null }, error: null }
      ),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe() {} } } })),
      signInWithPassword: vi.fn(async () => ({ data: { user: { email: 'a@b.c' }, session: {} }, error: null })),
      signOut: vi.fn(async () => ({ error: null })),
    },
    rpc: vi.fn(async (_name: string, args: any) => {
      const key = `${args.p_entity}:${args.p_entity_id}`;
      const cur = cloud.get(key);
      const ts = new Date(Date.now() + cloud.size).toISOString();

      // Simula que el servidor aplicó el cambio pero la respuesta se perdió.
      if (state.failOnce && state.failEntity === args.p_entity) {
        if (!cur) cloud.set(key, row(args.p_entity, args.p_entity_id, 1, args, ts));
        else {
          cur.payload = args.p_payload ?? cur.payload;
          cur.deleted = Boolean(args.p_deleted);
          cur.version += 1;
          cur.updated_at = ts;
        }
        state.failOnce = false;
        return { data: null, error: { message: 'Failed to fetch' } };
      }

      if (!cur) {
        const created = row(args.p_entity, args.p_entity_id, 1, args, ts);
        cloud.set(key, created);
        return { data: { status: 'ok', row: created }, error: null };
      }
      if (Number(cur.version) !== Number(args.p_base_version)) {
        return { data: { status: 'conflict', row: cur }, error: null };
      }
      cur.payload = args.p_payload ?? cur.payload;
      cur.deleted = Boolean(args.p_deleted);
      cur.version += 1;
      cur.updated_at = ts;
      return { data: { status: 'ok', row: cur }, error: null };
    }),
    from: vi.fn((table: string) => {
      const q: any = {
        _gt: null as string | null,
        select() {
          return q;
        },
        order() {
          return q;
        },
        limit() {
          return q;
        },
        gt(_col: string, value: string) {
          q._gt = value;
          return q;
        },
        then(resolve: (v: unknown) => void, reject: (e: unknown) => void) {
          try {
            let rows = [...cloud.values()].filter((r) => r.entity === table || table === 'sync_rows');
            if (q._gt) rows = rows.filter((r) => r.updated_at > q._gt);
            rows.sort((a, b) => (a.updated_at < b.updated_at ? -1 : 1));
            resolve({ data: rows, error: null });
          } catch (e) {
            reject(e);
          }
        },
      };
      return q;
    }),
  };

  return { client, cloud };
}

const state: CloudState = { authed: false, failEntity: null, failOnce: false };
let fake: ReturnType<typeof makeFakeSupabase>;

beforeEach(async () => {
  await resetAllData();
  state.authed = false;
  state.failEntity = null;
  state.failOnce = false;
  fake = makeFakeSupabase(state);
  (globalThis as any).__sbCreate = () => fake.client;
  // El cliente falso se inyecta en el singleton por la vía de configuración.
  await (cloudSync as any).saveConfig('https://mock.supabase.co', 'eyJmockmockmockmockmockmock0000');
  state.authed = true;
});

async function seedSessionWithTwoPlayers() {
  const p1 = await createPlayer('Ana Sync');
  const p2 = await createPlayer('Beto Sync');
  const s = await createSession({ date: '2026-12-31', durationMinutes: 120, courtCostCents: 2000 });
  await addExistingParticipants(s.id, [p1.id, p2.id]);
  return { p1, p2, sessionId: s.id };
}

describe('Auditoría de sincronización (motor real + nube simulada)', () => {
  it('un fallo de respuesta tras confirmar el servidor no duplica ni pierde datos al reintentar', async () => {
    const { sessionId } = await seedSessionWithTwoPlayers();
    const before = await db.sessions.get(sessionId);
    const incidentsBefore = before!.incidents.length;
    const participantsBefore = before!.participants.length;

    await (cloudSync as any).enqueueAllDocuments();
    expect(await pendingCount()).toBeGreaterThan(0);

    // La sesión se confirma en la nube pero el cliente recibe error de red.
    state.failEntity = 'session';
    state.failOnce = true;
    await cloudSync.syncNow();
    expect(await pendingCount()).toBeGreaterThan(0); // la sesión sigue en cola

    // La nube sí tiene la sesión (el commit ocurrió).
    const cloudSessionKey = `session:${sessionId}`;
    expect(fake.cloud.has(cloudSessionKey)).toBe(true);

    // Reintento: detecta versión, fusiona (idéntico) y completa.
    await cloudSync.syncNow();
    expect(await pendingCount()).toBe(0);

    const local = await db.sessions.get(sessionId);
    expect(local!.participants).toHaveLength(participantsBefore);
    // Reintento por respuesta perdida con datos idénticos: no se duplica ni
    // se inventa una incidencia de conflicto.
    const incidentIds = local!.incidents.map((i) => i.id);
    expect(new Set(incidentIds).size).toBe(incidentIds.length);
    expect(incidentIds.length).toBe(incidentsBefore);
    expect(local!.incidents.some((i) => i.type === 'sync_conflict')).toBe(false);
    const cloudRow = fake.cloud.get(cloudSessionKey);
    expect(cloudRow.version).toBeGreaterThanOrEqual(2);
    expect(cloudRow.payload.incidents).toHaveLength(incidentsBefore);
  });

  it('ediciones concurrentes de la misma jornada se fusionan sin perder participantes ni incidencias', async () => {
    const { sessionId } = await seedSessionWithTwoPlayers();
    const local = (await db.sessions.get(sessionId)) as Session;

    // Cambio local posterior a la última versión conocida.
    local.incidents.push({
      id: 'inc_local_only',
      at: new Date().toISOString(),
      type: 'manual',
      description: 'Nota creada en el dispositivo A sin conexión.',
      manual: true,
    });
    await db.sessions.put(local);

    // Cambio remoto (dispositivo B): otro participante y otra incidencia.
    const remote: Session = JSON.parse(JSON.stringify(local));
    remote.updatedAt = new Date(Date.now() + 5000).toISOString();
    remote.participants.push({
      playerId: 'ply_remote_3',
      name: 'Carla Remota',
      joinedAt: new Date().toISOString(),
      pays: true,
      paidCents: 0,
      attendance: 'present',
    } as any);
    remote.incidents.push({
      id: 'inc_remote_only',
      at: new Date().toISOString(),
      type: 'manual',
      description: 'Nota creada en el dispositivo B.',
      manual: true,
    });

    // La nube está en versión 2; este dispositivo solo conoce la 1.
    await metaSet(`ver:session:${sessionId}`, '1');
    fake.cloud.set(`session:${sessionId}`, {
      entity: 'session',
      entity_id: sessionId,
      payload: remote,
      deleted: false,
      version: 2,
      updated_at: new Date(Date.now() + 6000).toISOString(),
    });
    await enqueueUpsert('session', sessionId, local);

    await cloudSync.syncNow();

    const merged = (await db.sessions.get(sessionId))!;
    const playerIds = merged.participants.map((p) => p.playerId);
    expect(playerIds).toEqual(expect.arrayContaining([expect.any(String), expect.any(String), 'ply_remote_3']));
    expect(playerIds.filter((id) => id === 'ply_remote_3')).toHaveLength(1); // sin duplicar
    const incidentIds = merged.incidents.map((i) => i.id);
    expect(incidentIds).toContain('inc_local_only');
    expect(incidentIds).toContain('inc_remote_only');
    expect(new Set(incidentIds).size).toBe(incidentIds.length); // sin incidencias duplicadas
    expect(merged.incidents.some((i) => i.type === 'sync_conflict')).toBe(true); // conflicto visible

    const cloudPayload = fake.cloud.get(`session:${sessionId}`).payload as Session;
    expect(cloudPayload.participants.some((p) => p.playerId === 'ply_remote_3')).toBe(true);
    expect(cloudPayload.incidents.some((i) => i.id === 'inc_local_only')).toBe(true);
  });

  it('pull: descarga un jugador remoto y una segunda sincronización no lo duplica', async () => {
    fake.cloud.set('player:ply_cloud_1', {
      entity: 'player',
      entity_id: 'ply_cloud_1',
      payload: { id: 'ply_cloud_1', name: 'Jugador Nube', normName: 'jugador nube', active: true, createdAt: new Date().toISOString() },
      deleted: false,
      version: 1,
      updated_at: new Date().toISOString(),
    });

    await cloudSync.syncNow();
    expect(await db.players.count()).toBe(1);
    await cloudSync.syncNow();
    expect(await db.players.count()).toBe(1);
  });

  it('la cola sobrevive a cerrar y reabrir la base de datos (persistencia offline)', async () => {
    await enqueueUpsert('venue', 'ven_persist', { id: 'ven_persist', name: 'Cancha Persistente' });
    expect(await db.syncQueue.count()).toBe(1);
    await db.close();
    await db.open();
    expect(await db.syncQueue.count()).toBe(1);
    const op = await db.syncQueue.where('entityId').equals('ven_persist').first();
    expect(op?.entity).toBe('venue');
    expect(op?.kind).toBe('upsert');
  });
});
