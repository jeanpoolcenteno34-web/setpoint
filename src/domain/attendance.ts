import type { AttendanceStatus, SessionParticipant } from './types';

export interface AttendanceMeta {
  label: string;
  /** Tono visual usado por chips/botones. */
  tone: 'muted' | 'blue' | 'green' | 'amber' | 'red' | 'violet';
  description: string;
}

export const ATTENDANCE_ORDER: AttendanceStatus[] = [
  'pending',
  'confirmed',
  'present',
  'late',
  'left',
  'absent',
];

export const ATTENDANCE_META: Record<AttendanceStatus, AttendanceMeta> = {
  pending: { label: 'Pendiente', tone: 'muted', description: 'Aún no confirma su asistencia.' },
  confirmed: { label: 'Confirmado', tone: 'blue', description: 'Confirmó que vendrá.' },
  present: { label: 'Presente', tone: 'green', description: 'Llegó y está en la jornada.' },
  late: { label: 'Llegó tarde', tone: 'amber', description: 'Asistió, pero llegó después de la hora.' },
  left: { label: 'Se retiró', tone: 'violet', description: 'Se retiró antes de terminar la jornada.' },
  absent: { label: 'No asistió', tone: 'red', description: 'Estaba convocado pero no vino.' },
};

/** Las sesiones antiguas no tenían estado de asistencia: se asume que participaron. */
export function attendanceOf(p: Pick<SessionParticipant, 'attendance'>): AttendanceStatus {
  return p.attendance ?? 'present';
}

/** Estados que cuentan como asistencia real (presente, tarde o retirado tras asistir). */
export function wasPresent(status: AttendanceStatus): boolean {
  return status === 'present' || status === 'late' || status === 'left';
}
