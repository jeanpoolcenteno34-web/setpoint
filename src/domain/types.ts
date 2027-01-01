export type SessionStatus = 'active' | 'finished';

export interface Player {
  id: string;
  name: string;
  normName: string;
  createdAt: string;
  updatedAt?: string;
  active: boolean;
}

/* ------------------------------- Lugares ------------------------------- */

export type VenuePricingMode = 'free' | 'hourly' | 'fixed' | 'custom';

/** Tarifa opcional por una duración concreta (ej.: 2 horas → S/ 60.00). */
export interface VenueRateTier {
  id: string;
  durationMinutes: number;
  priceCents: number;
  label?: string;
}

export interface Venue {
  id: string;
  name: string;
  normName: string;
  /** free = cancha gratuita; hourly = tarifa por hora; fixed = precio por duración; custom = se escribe el costo en cada sesión. */
  pricingMode: VenuePricingMode;
  hourlyRateCents: number | null;
  fixedDurationMinutes: number | null;
  fixedPriceCents: number | null;
  tiers: VenueRateTier[];
  note?: string;
  active: boolean;
  createdAt: string;
  updatedAt?: string;
}

/* ----------------------------- Participantes ---------------------------- */

export type AttendanceStatus = 'pending' | 'confirmed' | 'present' | 'late' | 'left' | 'absent';

export interface SessionParticipant {
  playerId: string;
  /** Copia histórica del nombre al momento de unirse a la sesión. */
  name: string;
  joinedAt: string;
  /** Última modificación del participante (pago, asistencia, responsabilidad). */
  updatedAt?: string;
  /** Hora de entrada registrada (ISO). */
  arrivedAt?: string | null;
  leftAt?: string | null;
  /** Estado de asistencia de la jornada. La asistencia es independiente del pago y del deporte. */
  attendance?: AttendanceStatus;
  /** Responsable de compartir el costo de la cancha. */
  pays: boolean;
  /** Aporte manual en céntimos. Si es null/undefined se usa el cálculo automático. */
  dueOverrideCents?: number | null;
  overrideNote?: string;
  paidCents: number;
  paidAt?: string | null;
  /** True si la persona se creó como jugador nuevo durante esta sesión. */
  addedNew?: boolean;
}

export interface SessionTeam {
  id: string;
  name: string;
  colorIndex: number;
  playerIds: string[];
  createdAt: string;
  source: 'manual' | 'random' | 'balanced';
}

export interface SetSubstitution {
  id: string;
  at: string;
  playerOutId: string;
  playerInId: string;
  teamSide: 'A' | 'B';
  note?: string;
}

export interface MatchSet {
  id: string;
  number: number;
  /** Marcador numérico OPCIONAL. Puede ser null aunque el set tenga ganador. */
  scoreA: number | null;
  scoreB: number | null;
  /** Ganador explícito cuando no se registra marcador. Con marcador manda el puntaje. */
  winnerSide?: 'A' | 'B' | null;
  /** Apuesta por persona en céntimos para este set (null = sin apuesta). */
  betCentsPerPerson?: number | null;
  played: boolean;
  lineupA: string[];
  lineupB: string[];
  substitutions: SetSubstitution[];
  playedAt?: string | null;
}

export interface Match {
  id: string;
  name: string;
  scheduledAt: string;
  teamAId: string;
  teamBId: string;
  sets: MatchSet[];
  observations?: string;
  createdAt: string;
  updatedAt: string;
}

export type IncidentType =
  | 'session_created'
  | 'session_finished'
  | 'session_reopened'
  | 'session_updated'
  | 'venue_changed'
  | 'participant_added'
  | 'participant_removed'
  | 'participant_left'
  | 'participant_returned'
  | 'attendance_changed'
  | 'player_created'
  | 'responsibility_changed'
  | 'contribution_changed'
  | 'payment_changed'
  | 'collector_changed'
  | 'court_payment'
  | 'transfer_created'
  | 'team_created'
  | 'team_updated'
  | 'team_removed'
  | 'teams_generated'
  | 'match_created'
  | 'match_updated'
  | 'match_removed'
  | 'set_added'
  | 'set_removed'
  | 'set_result'
  | 'set_result_corrected'
  | 'lineup_changed'
  | 'substitution'
  | 'rental_impact'
  | 'set_bet'
  | 'sync_conflict'
  | 'manual';

export interface IncidentChange {
  label: string;
  before: string;
  after: string;
}

export interface Incident {
  id: string;
  at: string;
  type: IncidentType;
  description: string;
  manual?: boolean;
  people?: string[];
  playerIds?: string[];
  changes?: IncidentChange[];
}

export interface Session {
  id: string;
  /** Fecha local en formato YYYY-MM-DD. Puede haber varias jornadas el mismo día. */
  date: string;
  status: SessionStatus;
  createdAt: string;
  updatedAt: string;
  finishedAt?: string | null;
  /** Lugar opcional. Se guarda también el nombre como instantánea histórica. */
  venueId?: string | null;
  venueName?: string | null;
  /** 'free' = cancha gratuita confirmada; 'paid' = tiene o puede tener costo. */
  rentalMode?: 'free' | 'paid';
  /** Hora de inicio opcional HH:MM. */
  startTime?: string | null;
  /** Hora de finalización opcional HH:MM. */
  endTime?: string | null;
  courtCostCents: number;
  durationMinutes: number;
  notes?: string;
  /** Responsable de recaudación (participante que recibe el dinero). */
  collectorPlayerId?: string | null;
  /** Nombre del encargado de la cancha (puede no ser jugador). */
  courtManagerName?: string | null;
  /** Dinero entregado al encargado de la cancha, en céntimos. */
  courtPaidCents?: number | null;
  /** Responsable del sobrante (normalmente el recaudador). */
  surplusOwnerPlayerId?: string | null;
  /** Configuración de puntuación congelada al crear la sesión. */
  pointsWin: number;
  pointsDraw: number;
  pointsLoss: number;
  participants: SessionParticipant[];
  teams: SessionTeam[];
  matches: Match[];
  incidents: Incident[];
}

export interface PlayerStats {
  playerId: string;
  /** IDs de sesiones en las que el jugador participó (asistencia o alineación). */
  sessionsList: string[];
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  setsWon: number;
  setsLost: number;
  setsPlayed: number;
  points: number;
  winPct: number;
  setWinPct: number;
}

export type CashMovementType = 'income' | 'expense' | 'transfer';
export type CashCategory =
  | 'sobrante'
  | 'ingreso'
  | 'gasto'
  | 'cancha'
  | 'transferencia'
  | 'ajuste'
  | 'otro';

export interface CashMovement {
  id: string;
  /** Fecha efectiva YYYY-MM-DD. */
  date: string;
  createdAt: string;
  updatedAt?: string;
  type: CashMovementType;
  /** Siempre positivo, en céntimos. En transferencias es el monto movido entre responsables. */
  amountCents: number;
  description: string;
  category: CashCategory;
  /** true = sobrante generado automáticamente por una sesión. */
  auto: boolean;
  sourceKey?: string;
  sessionId?: string | null;
  sessionDate?: string | null;
  note?: string;
  /** Responsable/titular del dinero al que afecta el movimiento. */
  holderPlayerId?: string | null;
  /** En transferencias: titular origen. */
  fromHolderPlayerId?: string | null;
  /** En transferencias: titular destino. */
  toHolderPlayerId?: string | null;
  /** Identificador del par de movimientos de una transferencia (si se guarda como dos filas). */
  transferGroupId?: string | null;
}

export interface AppSettings {
  id: 'app';
  hourlyRateCents: number;
  defaultDurationMinutes: number;
  pointsWin: number;
  pointsDraw: number;
  pointsLoss: number;
  pinHash?: string | null;
  pinSalt?: string | null;
  /** Configuración de sincronización en la nube (Supabase). */
  cloudUrl?: string | null;
  cloudAnonKey?: string | null;
  cloudEnabled?: boolean;
  cloudEmail?: string | null;
  updatedAt: string;
}

export interface BackupFile {
  app: 'setpoint';
  schemaVersion: number;
  exportedAt: string;
  players: Player[];
  venues: Venue[];
  sessions: Session[];
  cashMovements: CashMovement[];
  settings: Omit<AppSettings, 'pinHash' | 'pinSalt' | 'cloudAnonKey'> & {
    pinHash?: null;
    pinSalt?: null;
    cloudAnonKey?: null;
  };
}

/* ------------------------- Cola de sincronización ------------------------ */

export type SyncEntityName = 'player' | 'venue' | 'session' | 'cashMovement';

export interface SyncQueueOp {
  /** Clave primaria autoincremental de Dexie. */
  localId?: number;
  opId: string;
  entity: SyncEntityName;
  entityId: string;
  kind: 'upsert' | 'delete';
  /** Instantánea de la entidad al encolar (para upserts). */
  payload?: unknown;
  createdAt: string;
  attempts: number;
  lastError?: string | null;
}

export interface SyncMetaRow {
  key: string;
  value: string;
}
