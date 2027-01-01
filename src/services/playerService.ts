import { db } from '../db/db';
import { cleanName, findSimilarPlayers, normalizeName, validatePlayerName } from '../domain/names';
import type { Player } from '../domain/types';
import { newId, nowIso } from './common';

export interface SimilarCheck {
  exact: Player | null;
  similar: Player[];
}

/** Consulta coincidencias exactas y nombres muy parecidos antes de crear/editar. */
export async function checkPlayerName(name: string, excludeId?: string): Promise<SimilarCheck> {
  const all = await db.players.toArray();
  return findSimilarPlayers(cleanName(name), all, excludeId);
}

export async function createPlayer(name: string, opts: { allowSimilar?: boolean } = {}): Promise<Player> {
  const clean = cleanName(name).toUpperCase();
  const err = validatePlayerName(clean);
  if (err) throw new Error(err);
  return db.transaction('rw', db.players, async () => {
    const all = await db.players.toArray();
    const res = findSimilarPlayers(clean, all);
    if (res.exact) throw new Error(`Ya existe un jugador llamado "${res.exact.name}".`);
    if (res.similar.length > 0 && !opts.allowSimilar) {
      throw new Error(`El nombre se parece a "${res.similar[0].name}", que ya existe.`);
    }
    const player: Player = {
      id: newId('ply'),
      name: clean,
      normName: normalizeName(clean),
      createdAt: nowIso(),
      active: true,
    };
    await db.players.add(player);
    return player;
  });
}

export async function updatePlayerName(id: string, name: string, opts: { allowSimilar?: boolean } = {}): Promise<Player> {
  const clean = cleanName(name).toUpperCase();
  const err = validatePlayerName(clean);
  if (err) throw new Error(err);
  return db.transaction('rw', db.players, async () => {
    const player = await db.players.get(id);
    if (!player) throw new Error('Jugador no encontrado.');
    const all = await db.players.toArray();
    const res = findSimilarPlayers(clean, all, id);
    if (res.exact) throw new Error(`Ya existe otro jugador llamado "${res.exact.name}".`);
    if (res.similar.length > 0 && !opts.allowSimilar) {
      throw new Error(`El nombre se parece a "${res.similar[0].name}", que ya existe.`);
    }
    const updated: Player = {
      ...player,
      name: clean,
      normName: normalizeName(clean),
      updatedAt: nowIso(),
    };
    await db.players.put(updated);
    return updated;
  });
}

export async function setPlayerActive(id: string, active: boolean): Promise<void> {
  await db.transaction('rw', db.players, async () => {
    const player = await db.players.get(id);
    if (!player) throw new Error('Jugador no encontrado.');
    if (player.active === active) return;
    await db.players.update(id, { active, updatedAt: nowIso() });
  });
}

/** Solo permite borrar definitivamente a un jugador sin ninguna participación histórica. */
export async function deletePlayerIfUnused(id: string): Promise<void> {
  await db.transaction('rw', db.players, db.sessions, async () => {
    const player = await db.players.get(id);
    if (!player) return;
    const sessions = await db.sessions.toArray();
    const used = sessions.some(
      (s) =>
        s.participants.some((p) => p.playerId === id) ||
        s.teams.some((t) => t.playerIds.includes(id)) ||
        s.matches.some((m) =>
          m.sets.some((set) => set.lineupA.includes(id) || set.lineupB.includes(id))
        )
    );
    if (used) {
      throw new Error('Este jugador tiene historial en sesiones. Desactívalo para conservar las estadísticas.');
    }
    await db.players.delete(id);
  });
}
