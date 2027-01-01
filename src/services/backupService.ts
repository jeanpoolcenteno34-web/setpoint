import { db, DEFAULT_SETTINGS, loadSettings } from '../db/db';
import { isValidDateStr } from '../domain/dates';
import { normalizeName } from '../domain/names';
import type {
  AppSettings,
  BackupFile,
  CashCategory,
  CashMovement,
  Incident,
  Match,
  MatchSet,
  Player,
  Session,
  SessionParticipant,
  SessionTeam,
  SetSubstitution,
  Venue,
} from '../domain/types';
import { newId, nowIso } from './common';

export const BACKUP_SCHEMA_VERSION = 2;

function fail(detail: string): never {
  throw new Error(`La copia de seguridad no es válida: ${detail}`);
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function reqStr(v: unknown, label: string, allowEmpty = false): string {
  if (typeof v !== 'string' || (!allowEmpty && v.trim() === '')) fail(`${label} inválido.`);
  return v;
}

function optStr(v: unknown): string | undefined {
  return typeof v === 'string' && v !== '' ? v : undefined;
}

function reqNum(v: unknown, label: string, opts: { integer?: boolean; min?: number } = {}): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(`${label} inválido.`);
  if (opts.integer && !Number.isInteger(v)) fail(`${label} debe ser entero.`);
  if (opts.min !== undefined && v < opts.min) fail(`${label} fuera de rango.`);
  return v;
}

function strArray(v: unknown, label: string): string[] {
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) fail(`${label} inválido.`);
  return [...(v as string[])];
}

function parsePlayers(raw: unknown): Player[] {
  if (!Array.isArray(raw)) fail('la lista de jugadores no existe.');
  const ids = new Set<string>();
  return raw.map((item, i) => {
    if (!isObj(item)) fail(`jugador #${i + 1} inválido.`);
    const id = reqStr(item.id, `id del jugador #${i + 1}`);
    if (ids.has(id)) fail(`id de jugador duplicado (${id}).`);
    ids.add(id);
    const name = reqStr(item.name, `nombre del jugador #${i + 1}`).trim();
    const createdAt = typeof item.createdAt === 'string' ? item.createdAt : nowIso();
    return {
      id,
      name,
      normName: normalizeName(name),
      createdAt,
      updatedAt: optStr(item.updatedAt),
      active: item.active !== false,
    };
  });
}

function parseParticipant(raw: unknown, label: string): SessionParticipant {
  if (!isObj(raw)) fail(`${label} inválido.`);
  const playerId = reqStr(raw.playerId, `playerId en ${label}`);
  const name = reqStr(raw.name, `nombre en ${label}`);
  const dueOverride =
    raw.dueOverrideCents === null || raw.dueOverrideCents === undefined
      ? null
      : reqNum(raw.dueOverrideCents, `aporte manual en ${label}`, { integer: true, min: 0 });
  const attendance =
    raw.attendance === 'pending' ||
    raw.attendance === 'confirmed' ||
    raw.attendance === 'present' ||
    raw.attendance === 'late' ||
    raw.attendance === 'left' ||
    raw.attendance === 'absent'
      ? raw.attendance
      : 'present';
  return {
    playerId,
    name,
    joinedAt: typeof raw.joinedAt === 'string' ? raw.joinedAt : nowIso(),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
    arrivedAt: typeof raw.arrivedAt === 'string' ? raw.arrivedAt : null,
    leftAt: typeof raw.leftAt === 'string' ? raw.leftAt : null,
    attendance,
    pays: raw.pays !== false,
    dueOverrideCents: dueOverride,
    overrideNote: optStr(raw.overrideNote),
    paidCents: raw.paidCents === undefined ? 0 : reqNum(raw.paidCents, `pagado en ${label}`, { integer: true, min: 0 }),
    paidAt: typeof raw.paidAt === 'string' ? raw.paidAt : null,
    addedNew: raw.addedNew === true ? true : undefined,
  };
}

function parseTeam(raw: unknown, label: string): SessionTeam {
  if (!isObj(raw)) fail(`${label} inválido.`);
  const source = raw.source === 'random' || raw.source === 'balanced' || raw.source === 'manual' ? raw.source : 'manual';
  return {
    id: reqStr(raw.id, `id de ${label}`),
    name: reqStr(raw.name, `nombre de ${label}`),
    colorIndex: raw.colorIndex === undefined ? 0 : reqNum(raw.colorIndex, `color de ${label}`, { integer: true, min: 0 }),
    playerIds: strArray(raw.playerIds, `plantilla de ${label}`),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : nowIso(),
    source,
  };
}

function parseSubstitution(raw: unknown, label: string): SetSubstitution {
  if (!isObj(raw)) fail(`${label} inválido.`);
  const side = raw.teamSide === 'A' || raw.teamSide === 'B' ? raw.teamSide : fail(`lado de ${label} inválido.`);
  return {
    id: reqStr(raw.id, `id de ${label}`),
    at: typeof raw.at === 'string' ? raw.at : nowIso(),
    playerOutId: reqStr(raw.playerOutId, `sale en ${label}`),
    playerInId: reqStr(raw.playerInId, `entra en ${label}`),
    teamSide: side,
    note: optStr(raw.note),
  };
}

function parseSet(raw: unknown, label: string): MatchSet {
  if (!isObj(raw)) fail(`${label} inválido.`);
  const scoreA = raw.scoreA === null || raw.scoreA === undefined ? null : reqNum(raw.scoreA, `scoreA de ${label}`, { integer: true, min: 0 });
  const scoreB = raw.scoreB === null || raw.scoreB === undefined ? null : reqNum(raw.scoreB, `scoreB de ${label}`, { integer: true, min: 0 });
  if (!Array.isArray(raw.substitutions)) fail(`cambios de ${label} inválidos.`);
  return {
    id: reqStr(raw.id, `id de ${label}`),
    number: reqNum(raw.number, `número de ${label}`, { integer: true, min: 1 }),
    scoreA,
    scoreB,
    winnerSide: raw.winnerSide === 'A' || raw.winnerSide === 'B' ? raw.winnerSide : null,
    betCentsPerPerson:
      raw.betCentsPerPerson === null || raw.betCentsPerPerson === undefined
        ? null
        : reqNum(raw.betCentsPerPerson, `apuesta de ${label}`, { integer: true, min: 1 }),
    played: raw.played === true,
    lineupA: strArray(raw.lineupA ?? [], `alineación A de ${label}`),
    lineupB: strArray(raw.lineupB ?? [], `alineación B de ${label}`),
    substitutions: raw.substitutions.map((s, i) => parseSubstitution(s, `${label} cambio #${i + 1}`)),
    playedAt: typeof raw.playedAt === 'string' ? raw.playedAt : null,
  };
}

function parseMatch(raw: unknown, label: string): Match {
  if (!isObj(raw)) fail(`${label} inválido.`);
  if (!Array.isArray(raw.sets)) fail(`sets de ${label} inválidos.`);
  return {
    id: reqStr(raw.id, `id de ${label}`),
    name: reqStr(raw.name, `nombre de ${label}`),
    scheduledAt: typeof raw.scheduledAt === 'string' ? raw.scheduledAt : nowIso(),
    teamAId: reqStr(raw.teamAId, `equipo A de ${label}`),
    teamBId: reqStr(raw.teamBId, `equipo B de ${label}`),
    sets: raw.sets.map((s, i) => parseSet(s, `${label} set #${i + 1}`)),
    observations: optStr(raw.observations),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : nowIso(),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : nowIso(),
  };
}

function parseIncident(raw: unknown, label: string): Incident {
  if (!isObj(raw)) fail(`${label} inválida.`);
  const changes = Array.isArray(raw.changes)
    ? raw.changes.map((c, i) => {
        if (!isObj(c)) fail(`cambio #${i + 1} de ${label} inválido.`);
        return {
          label: String(c.label ?? ''),
          before: String(c.before ?? ''),
          after: String(c.after ?? ''),
        };
      })
    : undefined;
  return {
    id: reqStr(raw.id, `id de ${label}`),
    at: typeof raw.at === 'string' ? raw.at : nowIso(),
    type: (typeof raw.type === 'string' ? raw.type : 'manual') as Incident['type'],
    description: typeof raw.description === 'string' ? raw.description : '',
    manual: raw.manual === true ? true : undefined,
    people: Array.isArray(raw.people) ? raw.people.map(String) : undefined,
    playerIds: Array.isArray(raw.playerIds) ? raw.playerIds.map(String) : undefined,
    changes: changes && changes.length ? changes : undefined,
  };
}

function parseSessions(raw: unknown): Session[] {
  if (!Array.isArray(raw)) fail('la lista de sesiones no existe.');
  const ids = new Set<string>();
  const dates = new Set<string>();
  return raw.map((item, i) => {
    const label = `sesión #${i + 1}`;
    if (!isObj(item)) fail(`${label} inválida.`);
    const id = reqStr(item.id, `id de ${label}`);
    if (ids.has(id)) fail(`id de sesión duplicado (${id}).`);
    ids.add(id);
    const date = reqStr(item.date, `fecha de ${label}`);
    if (!isValidDateStr(date)) fail(`fecha inválida en ${label}.`);
    if (dates.has(date)) fail(`hay dos sesiones con la fecha ${date}.`);
    dates.add(date);
    if (!Array.isArray(item.participants) || !Array.isArray(item.teams) || !Array.isArray(item.matches) || !Array.isArray(item.incidents)) {
      fail(`${label} no tiene participantes/equipos/partidos/incidencias completos.`);
    }
    const participants = item.participants.map((p, j) => parseParticipant(p, `${label} participante #${j + 1}`));
    const pids = new Set(participants.map((p) => p.playerId));
    if (pids.size !== participants.length) fail(`${label} tiene participantes duplicados.`);
    const teams = item.teams.map((t, j) => parseTeam(t, `${label} equipo #${j + 1}`));
    const matches = item.matches.map((m, j) => parseMatch(m, `${label} partido #${j + 1}`));
    const incidents = item.incidents.map((inc, j) => parseIncident(inc, `${label} incidencia #${j + 1}`));
    return {
      id,
      date,
      status: item.status === 'finished' ? 'finished' : 'active',
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
      updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : nowIso(),
      finishedAt: typeof item.finishedAt === 'string' ? item.finishedAt : null,
      venueId: typeof item.venueId === 'string' ? item.venueId : null,
      venueName: optStr(item.venueName),
      rentalMode: item.rentalMode === 'free' ? 'free' : 'paid',
      startTime: typeof item.startTime === 'string' ? item.startTime : null,
      endTime: typeof item.endTime === 'string' ? item.endTime : null,
      courtCostCents: reqNum(item.courtCostCents, `costo de cancha de ${label}`, { integer: true, min: 0 }),
      durationMinutes: reqNum(item.durationMinutes, `duración de ${label}`, { min: 1 }),
      notes: optStr(item.notes),
      collectorPlayerId: typeof item.collectorPlayerId === 'string' ? item.collectorPlayerId : null,
      courtManagerName: optStr(item.courtManagerName),
      courtPaidCents:
        item.courtPaidCents === null || item.courtPaidCents === undefined
          ? null
          : reqNum(item.courtPaidCents, `pago al encargado de ${label}`, { integer: true, min: 0 }),
      surplusOwnerPlayerId: typeof item.surplusOwnerPlayerId === 'string' ? item.surplusOwnerPlayerId : null,
      pointsWin: item.pointsWin === undefined ? 3 : reqNum(item.pointsWin, `puntos victoria de ${label}`, { integer: true, min: 0 }),
      pointsDraw: item.pointsDraw === undefined ? 1 : reqNum(item.pointsDraw, `puntos empate de ${label}`, { integer: true, min: 0 }),
      pointsLoss: item.pointsLoss === undefined ? 0 : reqNum(item.pointsLoss, `puntos derrota de ${label}`, { integer: true, min: 0 }),
      participants,
      teams,
      matches,
      incidents,
    };
  });
}

const CASH_CATEGORIES: CashCategory[] = [
  'sobrante',
  'ingreso',
  'gasto',
  'cancha',
  'transferencia',
  'ajuste',
  'otro',
];

function parseVenues(raw: unknown): Venue[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) fail('la lista de lugares no existe.');
  const ids = new Set<string>();
  const names = new Set<string>();
  return raw.map((item, i) => {
    const label = `lugar #${i + 1}`;
    if (!isObj(item)) fail(`${label} inválido.`);
    const id = reqStr(item.id, `id de ${label}`);
    if (ids.has(id)) fail(`id de lugar duplicado (${id}).`);
    ids.add(id);
    const name = reqStr(item.name, `nombre de ${label}`).trim();
    const norm = normalizeName(name);
    if (names.has(norm)) fail(`lugar duplicado: ${name}.`);
    names.add(norm);
    const pricingMode =
      item.pricingMode === 'free' || item.pricingMode === 'hourly' || item.pricingMode === 'fixed'
        ? item.pricingMode
        : 'custom';
    const tiers = Array.isArray(item.tiers)
      ? item.tiers
          .map((t: unknown) => {
            if (!isObj(t)) return null;
            const durationMinutes = reqNum(t.durationMinutes, 'duración de tarifa', { integer: true, min: 15 });
            const priceCents = reqNum(t.priceCents, 'precio de tarifa', { integer: true, min: 0 });
            return { id: optStr(t.id) ?? newId('vtier'), durationMinutes, priceCents, label: optStr(t.label) };
          })
          .filter((t): t is NonNullable<typeof t> => t !== null)
      : [];
    return {
      id,
      name,
      normName: norm,
      pricingMode,
      hourlyRateCents:
        item.hourlyRateCents === null || item.hourlyRateCents === undefined
          ? null
          : reqNum(item.hourlyRateCents, 'tarifa por hora', { integer: true, min: 0 }),
      fixedDurationMinutes:
        item.fixedDurationMinutes === null || item.fixedDurationMinutes === undefined
          ? null
          : reqNum(item.fixedDurationMinutes, 'duración fija', { integer: true, min: 15 }),
      fixedPriceCents:
        item.fixedPriceCents === null || item.fixedPriceCents === undefined
          ? null
          : reqNum(item.fixedPriceCents, 'precio fijo', { integer: true, min: 0 }),
      tiers,
      note: optStr(item.note),
      active: item.active !== false,
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
      updatedAt: optStr(item.updatedAt),
    };
  });
}

function parseMovements(raw: unknown): CashMovement[] {
  if (!Array.isArray(raw)) fail('la lista de movimientos de caja no existe.');
  const ids = new Set<string>();
  return raw.map((item, i) => {
    const label = `movimiento #${i + 1}`;
    if (!isObj(item)) fail(`${label} inválido.`);
    const id = reqStr(item.id, `id de ${label}`);
    if (ids.has(id)) fail(`id de movimiento duplicado (${id}).`);
    ids.add(id);
    const date = reqStr(item.date, `fecha de ${label}`);
    if (!isValidDateStr(date)) fail(`fecha inválida en ${label}.`);
    const type =
      item.type === 'expense'
        ? 'expense'
        : item.type === 'income'
          ? 'income'
          : item.type === 'transfer'
            ? 'transfer'
            : fail(`tipo inválido en ${label}.`);
    const category = CASH_CATEGORIES.includes(item.category as CashCategory) ? (item.category as CashCategory) : 'otro';
    return {
      id,
      date,
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
      updatedAt: optStr(item.updatedAt),
      type,
      amountCents: reqNum(item.amountCents, `monto de ${label}`, { integer: true, min: 1 }),
      description: reqStr(item.description, `descripción de ${label}`),
      category,
      auto: item.auto === true,
      sourceKey: optStr(item.sourceKey),
      sessionId: typeof item.sessionId === 'string' ? item.sessionId : null,
      sessionDate: typeof item.sessionDate === 'string' ? item.sessionDate : null,
      note: optStr(item.note),
      holderPlayerId: typeof item.holderPlayerId === 'string' ? item.holderPlayerId : null,
      fromHolderPlayerId: typeof item.fromHolderPlayerId === 'string' ? item.fromHolderPlayerId : null,
      toHolderPlayerId: typeof item.toHolderPlayerId === 'string' ? item.toHolderPlayerId : null,
      transferGroupId: optStr(item.transferGroupId),
    };
  });
}

/** Valida y normaliza una copia de seguridad. Lanza un error descriptivo si no es válida. */
export function validateBackup(raw: unknown): BackupFile {
  if (!isObj(raw)) fail('el archivo no contiene un objeto JSON.');
  if (raw.app !== 'setpoint') fail('el archivo no pertenece a SetPoint.');
  const schemaVersion = reqNum(raw.schemaVersion, 'versión del formato', { integer: true, min: 1 });
  if (schemaVersion > BACKUP_SCHEMA_VERSION) fail('la copia fue creada con una versión más reciente de la aplicación.');
  const players = parsePlayers(raw.players);
  const venues = parseVenues(raw.venues);
  const sessions = parseSessions(raw.sessions);
  const cashMovements = parseMovements(raw.cashMovements);
  if (!isObj(raw.settings)) fail('falta la configuración.');
  const s = raw.settings;
  const settings = {
    id: 'app' as const,
    hourlyRateCents: s.hourlyRateCents === undefined ? DEFAULT_SETTINGS.hourlyRateCents : reqNum(s.hourlyRateCents, 'tarifa por hora', { integer: true, min: 0 }),
    defaultDurationMinutes:
      s.defaultDurationMinutes === undefined ? DEFAULT_SETTINGS.defaultDurationMinutes : reqNum(s.defaultDurationMinutes, 'duración por defecto', { integer: true, min: 15 }),
    pointsWin: s.pointsWin === undefined ? DEFAULT_SETTINGS.pointsWin : reqNum(s.pointsWin, 'puntos por victoria', { integer: true, min: 0 }),
    pointsDraw: s.pointsDraw === undefined ? DEFAULT_SETTINGS.pointsDraw : reqNum(s.pointsDraw, 'puntos por empate', { integer: true, min: 0 }),
    pointsLoss: s.pointsLoss === undefined ? DEFAULT_SETTINGS.pointsLoss : reqNum(s.pointsLoss, 'puntos por derrota', { integer: true, min: 0 }),
    pinHash: null,
    pinSalt: null,
    updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt : nowIso(),
  };
  return {
    app: 'setpoint',
    schemaVersion,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : nowIso(),
    players,
    venues,
    sessions,
    cashMovements,
    settings,
  };
}

export async function exportBackupJson(): Promise<string> {
  const [players, venues, sessions, cashMovements, settings] = await Promise.all([
    db.players.toArray(),
    db.venues.toArray(),
    db.sessions.toArray(),
    db.cashMovements.toArray(),
    loadSettings(),
  ]);
  const { pinHash: _pinHash, pinSalt: _pinSalt, cloudAnonKey: _cloudAnonKey, ...safeSettings } = settings;
  const backup: BackupFile = {
    app: 'setpoint',
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: nowIso(),
    players,
    venues,
    sessions: sessions.sort((a, b) => (a.date < b.date ? -1 : 1)),
    cashMovements,
    settings: safeSettings,
  };
  return JSON.stringify(backup, null, 2);
}

/** Reemplaza TODOS los datos por los de la copia de seguridad. El PIN y la config. de nube locales se conservan. */
export async function importBackup(raw: unknown): Promise<{
  players: number;
  venues: number;
  sessions: number;
  movements: number;
}> {
  const backup = validateBackup(raw);
  await db.transaction(
    'rw',
    [db.players, db.venues, db.sessions, db.cashMovements, db.settings],
    async () => {
      const current = await loadSettings();
      await db.players.clear();
      await db.venues.clear();
      await db.sessions.clear();
      await db.cashMovements.clear();
      await db.players.bulkAdd(backup.players);
      await db.venues.bulkAdd(backup.venues);
      await db.sessions.bulkAdd(backup.sessions);
      await db.cashMovements.bulkAdd(backup.cashMovements);
      const nextSettings: AppSettings = {
        ...current,
        id: 'app',
        hourlyRateCents: backup.settings.hourlyRateCents,
        defaultDurationMinutes: backup.settings.defaultDurationMinutes,
        pointsWin: backup.settings.pointsWin,
        pointsDraw: backup.settings.pointsDraw,
        pointsLoss: backup.settings.pointsLoss,
        // PIN y credenciales de nube del dispositivo NO se restauran desde el archivo.
        pinHash: current.pinHash ?? null,
        pinSalt: current.pinSalt ?? null,
        cloudUrl: current.cloudUrl ?? null,
        cloudAnonKey: current.cloudAnonKey ?? null,
        cloudEnabled: current.cloudEnabled ?? false,
        cloudEmail: current.cloudEmail ?? null,
        updatedAt: nowIso(),
      };
      await db.settings.put(nextSettings);
    }
  );
  return {
    players: backup.players.length,
    venues: backup.venues.length,
    sessions: backup.sessions.length,
    movements: backup.cashMovements.length,
  };
}

/** Borra todos los datos de la aplicación y restaura la configuración inicial. */
export async function resetAllData(): Promise<void> {
  await db.transaction('rw', [db.players, db.sessions, db.cashMovements, db.settings], async () => {
    await db.players.clear();
    await db.sessions.clear();
    await db.cashMovements.clear();
    await db.settings.clear();
    await db.settings.put({ ...DEFAULT_SETTINGS, updatedAt: nowIso() });
  });
}
