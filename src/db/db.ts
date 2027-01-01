import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  CashMovement,
  Player,
  Session,
  SyncMetaRow,
  SyncQueueOp,
  Venue,
} from '../domain/types';

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'app',
  hourlyRateCents: 3000,
  defaultDurationMinutes: 120,
  pointsWin: 3,
  pointsDraw: 1,
  pointsLoss: 0,
  pinHash: null,
  pinSalt: null,
  cloudUrl: null,
  cloudAnonKey: null,
  cloudEnabled: false,
  cloudEmail: null,
  updatedAt: new Date(0).toISOString(),
};

export class SetPointDB extends Dexie {
  players!: Table<Player, string>;
  venues!: Table<Venue, string>;
  sessions!: Table<Session, string>;
  cashMovements!: Table<CashMovement, string>;
  settings!: Table<AppSettings, string>;
  syncQueue!: Table<SyncQueueOp, number>;
  syncMeta!: Table<SyncMetaRow, string>;

  constructor(name = 'setpoint-db') {
    super(name);
    this.version(1).stores({
      players: 'id, normName, name, active, createdAt',
      sessions: 'id, date, status, createdAt',
      cashMovements: 'id, date, type, sessionId, sourceKey, auto, createdAt',
      settings: 'id',
    });

    this.version(2)
      .stores({
        players: 'id, normName, name, active, createdAt',
        venues: 'id, normName, name, active, createdAt',
        sessions: 'id, date, status, venueId, createdAt',
        cashMovements: 'id, date, type, sessionId, sourceKey, auto, holderPlayerId, createdAt',
        settings: 'id',
        syncQueue: '++localId, opId, entity, entityId, createdAt',
        syncMeta: 'key',
      })
      .upgrade((tx) =>
        tx
          .table('sessions')
          .toCollection()
          .modify((s: Session) => {
            if (!s.rentalMode) s.rentalMode = 'paid';
            if (s.venueId === undefined) s.venueId = null;
            if (s.venueName === undefined) s.venueName = null;
            if (s.startTime === undefined) s.startTime = null;
            if (s.endTime === undefined) s.endTime = null;
            if (s.collectorPlayerId === undefined) s.collectorPlayerId = null;
            if (s.courtManagerName === undefined) s.courtManagerName = null;
            if (s.courtPaidCents === undefined) s.courtPaidCents = null;
            if (s.surplusOwnerPlayerId === undefined) s.surplusOwnerPlayerId = null;
            for (const p of s.participants ?? []) {
              if (!p.attendance) p.attendance = 'present';
              if (p.arrivedAt === undefined) p.arrivedAt = p.joinedAt ?? null;
            }
            for (const m of s.matches ?? []) {
              for (const set of m.sets ?? []) {
                if (set.winnerSide === undefined) set.winnerSide = null;
              }
            }
          })
      );
  }
}

export const db = new SetPointDB();

/** Devuelve la configuración y crea la fila por defecto si no existe. */
export async function loadSettings(): Promise<AppSettings> {
  const existing = await db.settings.get('app');
  if (existing) return existing;
  const fresh: AppSettings = { ...DEFAULT_SETTINGS, updatedAt: new Date().toISOString() };
  await db.settings.put(fresh);
  return fresh;
}
