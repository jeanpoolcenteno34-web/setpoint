import {
  ArrowLeftRight,
  CircleCheck,
  CircleDollarSign,
  CirclePlus,
  Clock,
  CloudOff,
  FileText,
  Flag,
  HandCoins,
  LogIn,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  RotateCcw,
  Shuffle,
  Swords,
  Trash2,
  TriangleAlert,
  Trophy,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { formatTime } from '../domain/dates';
import type { Incident, IncidentType } from '../domain/types';

export type IncidentTone = 'neutral' | 'money' | 'team' | 'result' | 'warning' | 'manual';

export interface IncidentMeta {
  label: string;
  icon: LucideIcon;
  tone: IncidentTone;
}

export const INCIDENT_META: Record<IncidentType, IncidentMeta> = {
  session_created: { label: 'Sesión', icon: Flag, tone: 'neutral' },
  session_finished: { label: 'Sesión', icon: CircleCheck, tone: 'neutral' },
  session_reopened: { label: 'Sesión', icon: RotateCcw, tone: 'neutral' },
  session_updated: { label: 'Sesión', icon: Pencil, tone: 'neutral' },
  venue_changed: { label: 'Lugar', icon: MapPin, tone: 'neutral' },
  participant_added: { label: 'Participantes', icon: UserPlus, tone: 'neutral' },
  participant_removed: { label: 'Participantes', icon: UserMinus, tone: 'warning' },
  participant_left: { label: 'Asistencia', icon: LogOut, tone: 'neutral' },
  participant_returned: { label: 'Asistencia', icon: LogIn, tone: 'neutral' },
  attendance_changed: { label: 'Asistencia', icon: Clock, tone: 'neutral' },
  player_created: { label: 'Participantes', icon: UserPlus, tone: 'neutral' },
  responsibility_changed: { label: 'Pagos y aportes', icon: UserCheck, tone: 'money' },
  contribution_changed: { label: 'Pagos y aportes', icon: HandCoins, tone: 'money' },
  payment_changed: { label: 'Pagos y aportes', icon: CircleDollarSign, tone: 'money' },
  collector_changed: { label: 'Recaudación', icon: Wallet, tone: 'money' },
  court_payment: { label: 'Pago de cancha', icon: HandCoins, tone: 'money' },
  transfer_created: { label: 'Transferencias', icon: ArrowLeftRight, tone: 'money' },
  sync_conflict: { label: 'Sincronización', icon: CloudOff, tone: 'warning' },
  team_created: { label: 'Equipos y cambios', icon: Users, tone: 'team' },
  team_updated: { label: 'Equipos y cambios', icon: Pencil, tone: 'team' },
  team_removed: { label: 'Equipos y cambios', icon: Trash2, tone: 'warning' },
  teams_generated: { label: 'Equipos y cambios', icon: Shuffle, tone: 'team' },
  match_created: { label: 'Resultados', icon: Swords, tone: 'result' },
  match_updated: { label: 'Resultados', icon: Pencil, tone: 'result' },
  match_removed: { label: 'Resultados', icon: Trash2, tone: 'warning' },
  set_added: { label: 'Resultados', icon: CirclePlus, tone: 'result' },
  set_removed: { label: 'Resultados', icon: Trash2, tone: 'warning' },
  set_result: { label: 'Resultados', icon: Trophy, tone: 'result' },
  set_result_corrected: { label: 'Resultados', icon: Pencil, tone: 'result' },
  lineup_changed: { label: 'Equipos y cambios', icon: Users, tone: 'team' },
  substitution: { label: 'Equipos y cambios', icon: ArrowLeftRight, tone: 'team' },
  rental_impact: { label: 'Pagos y aportes', icon: TriangleAlert, tone: 'warning' },
  set_bet: { label: 'Apuestas', icon: HandCoins, tone: 'money' },
  manual: { label: 'Observación', icon: FileText, tone: 'manual' },
};

export function incidentMeta(type: IncidentType): IncidentMeta {
  return INCIDENT_META[type] ?? { label: 'Otro', icon: Plus, tone: 'neutral' };
}

export type IncidentGroup = 'all' | 'manual' | 'money' | 'team' | 'result' | 'session';

export function incidentMatchesGroup(inc: Incident, group: IncidentGroup): boolean {
  if (group === 'all') return true;
  if (group === 'manual') return inc.type === 'manual';
  const tone = incidentMeta(inc.type).tone;
  if (group === 'result') return tone === 'result';
  if (group === 'team') return tone === 'team' || inc.type === 'rental_impact';
  if (group === 'money') return tone === 'money' || tone === 'warning' || inc.type === 'participant_added' || inc.type === 'participant_removed';
  if (group === 'session')
    return [
      'session_created',
      'session_finished',
      'session_reopened',
      'session_updated',
      'venue_changed',
      'participant_left',
      'participant_returned',
      'attendance_changed',
      'player_created',
    ].includes(inc.type);
  return true;
}

export function IncidentItem({
  incident,
  onDelete,
}: {
  incident: Incident;
  onDelete?: () => void;
}) {
  const meta = incidentMeta(incident.type);
  const Icon = meta.icon;
  return (
    <article className={`incident-item tone-${meta.tone}`}>
      <div className="incident-icon" aria-hidden="true">
        <Icon size={17} />
      </div>
      <div className="incident-main">
        <div className="incident-top">
          <span className="incident-type">{meta.label}</span>
          <time className="incident-time" dateTime={incident.at}>
            {formatTime(incident.at)}
          </time>
        </div>
        <p className="incident-desc">{incident.description}</p>
        {incident.people && incident.people.length > 0 && (
          <div className="incident-people">
            {incident.people.map((p, i) => (
              <span key={`${p}-${i}`} className="person-tag">
                {p}
              </span>
            ))}
          </div>
        )}
        {incident.changes && incident.changes.length > 0 && (
          <div className="incident-changes">
            {incident.changes.map((c, i) => (
              <div key={i} className="incident-change">
                <span className="change-label">{c.label}</span>
                <span className="change-before">{c.before}</span>
                <span className="change-arrow" aria-hidden="true">
                  →
                </span>
                <span className="change-after">{c.after}</span>
              </div>
            ))}
          </div>
        )}
        {onDelete && (
          <button type="button" className="link-btn danger incident-delete" onClick={onDelete}>
            <Trash2 size={14} /> Eliminar observación
          </button>
        )}
      </div>
    </article>
  );
}
