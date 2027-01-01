import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { todayStr } from '../domain/dates';
import type { AppSettings, CashMovement, Player, Session, Venue } from '../domain/types';

export function useSettings(): AppSettings | undefined {
  return useLiveQuery(async () => {
    const s = await db.settings.get('app');
    if (s) return s;
    // Aún no existe: usar valores por defecto en memoria (loadSettings la crea al iniciar).
    return undefined;
  }, []);
}

export function useSessions(): Session[] | undefined {
  return useLiveQuery(async () => {
    const all = await db.sessions.toArray();
    return all.sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
    });
  }, []);
}

export function useVenues(includeInactive = false): Venue[] | undefined {
  return useLiveQuery(async () => {
    const all = await db.venues.toArray();
    return all
      .filter((v) => includeInactive || v.active)
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [includeInactive]);
}

export function usePlayers(): Player[] | undefined {
  return useLiveQuery(async () => {
    const all = await db.players.toArray();
    return all.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, []);
}

export function useCashMovements(): CashMovement[] | undefined {
  return useLiveQuery(async () => {
    const all = await db.cashMovements.toArray();
    return all.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, []);
}

export function useSession(id: string | undefined): Session | null | undefined {
  return useLiveQuery(async () => {
    if (!id) return null;
    const s = await db.sessions.get(id);
    return s ?? null;
  }, [id]);
}

export function activeSessionOf(sessions: Session[]): Session | null {
  const active = sessions.filter((s) => s.status === 'active');
  if (active.length === 0) return null;
  return [...active].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
}

/** Sesión que muestra la pestaña «Sesión»: activa, si no la de hoy, si no la más reciente. */
export function focusSessionOf(sessions: Session[]): Session | null {
  const active = activeSessionOf(sessions);
  if (active) return active;
  const today = todayStr();
  const todaySession = sessions.find((s) => s.date === today);
  if (todaySession) return todaySession;
  return sessions[0] ?? null;
}
