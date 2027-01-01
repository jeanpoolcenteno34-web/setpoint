import { db } from '../db/db';
import { cleanName, normalizeName } from '../domain/names';
import { isPlayedSet } from '../domain/stats';
import type { GeneratedTeamDraft } from '../domain/teams';
import { TEAM_COLORS } from '../domain/teams';
import type { IncidentChange, Session, SessionTeam } from '../domain/types';
import { appendIncident, assert, newId, nowIso } from './common';
import { validateTeamRoster } from '../domain/validation';

async function loadSession(id: string): Promise<Session> {
  const s = await db.sessions.get(id);
  assert(s, 'Sesión no encontrada.');
  return s;
}

function teamNameTaken(session: Session, name: string, excludeId?: string): boolean {
  const norm = normalizeName(name);
  return session.teams.some((t) => t.id !== excludeId && normalizeName(t.name) === norm);
}

function validateTeamName(session: Session, rawName: string, excludeId?: string): string {
  const name = cleanName(rawName).toUpperCase();
  if (name.length < 1) throw new Error('El equipo necesita un nombre.');
  if (name.length > 30) throw new Error('El nombre del equipo no puede superar los 30 caracteres.');
  if (teamNameTaken(session, name, excludeId)) throw new Error(`Ya existe un equipo llamado «${name}» en esta sesión.`);
  return name;
}

function nextColorIndex(session: Session): number {
  const used = new Set(session.teams.map((t) => t.colorIndex % TEAM_COLORS.length));
  for (let i = 0; i < TEAM_COLORS.length; i++) if (!used.has(i)) return i;
  return session.teams.length % TEAM_COLORS.length;
}

function nameList(session: Session, ids: string[]): string {
  const map = new Map(session.participants.map((p) => [p.playerId, p.name]));
  return ids.map((id) => map.get(id) ?? 'Jugador').join(', ');
}

export async function createTeam(
  sessionId: string,
  input: { name: string; playerIds: string[]; source?: SessionTeam['source'] }
): Promise<SessionTeam> {
  return db.transaction('rw', db.sessions, async () => {
    const session = await loadSession(sessionId);
    const name = validateTeamName(session, input.name);
    const roster = Array.from(new Set(input.playerIds));
    const err = validateTeamRoster(session, roster);
    if (err) throw new Error(err);
    const team: SessionTeam = {
      id: newId('team'),
      name,
      colorIndex: nextColorIndex(session),
      playerIds: roster,
      createdAt: nowIso(),
      source: input.source ?? 'manual',
    };
    session.teams.push(team);
    appendIncident(session, 'team_created', `Se creó el equipo «${name}»: ${nameList(session, roster)}.`, {
      people: roster.map((id) => session.participants.find((p) => p.playerId === id)?.name ?? 'Jugador'),
      playerIds: roster,
    });
    await db.sessions.put(session);
    return team;
  });
}

export async function updateTeam(
  sessionId: string,
  teamId: string,
  patch: { name?: string; playerIds?: string[] },
  opts: { updatePendingLineups?: boolean } = {}
): Promise<SessionTeam> {
  return db.transaction('rw', db.sessions, async () => {
    const session = await loadSession(sessionId);
    const team = session.teams.find((t) => t.id === teamId);
    assert(team, 'Equipo no encontrado.');

    const oldName = team.name;
    const oldRoster = [...team.playerIds];
    let newName = oldName;
    let newRoster = oldRoster;

    if (patch.name !== undefined) {
      newName = validateTeamName(session, patch.name, teamId);
    }
    if (patch.playerIds !== undefined) {
      newRoster = Array.from(new Set(patch.playerIds));
      const err = validateTeamRoster(session, newRoster);
      if (err) throw new Error(err);
    }
    const nameChanged = newName !== oldName;
    const rosterChanged =
      oldRoster.length !== newRoster.length || oldRoster.some((id, i) => id !== newRoster[i]);

    if (!nameChanged && !rosterChanged) return team;

    if (nameChanged) {
      team.name = newName;
      appendIncident(session, 'team_updated', `Se renombró el equipo «${oldName}» a «${newName}».`, {
        changes: [{ label: 'Nombre del equipo', before: oldName, after: newName }],
      });
    }
    if (rosterChanged) {
      const added = newRoster.filter((id) => !oldRoster.includes(id));
      const removed = oldRoster.filter((id) => !newRoster.includes(id));
      team.playerIds = newRoster;
      const parts: string[] = [];
      if (removed.length) parts.push(`salen ${nameList(session, removed)}`);
      if (added.length) parts.push(`entran ${nameList(session, added)}`);
      const changes: IncidentChange[] = [
        {
          label: 'Plantilla',
          before: nameList(session, oldRoster) || '—',
          after: nameList(session, newRoster) || '—',
        },
      ];

      if (opts.updatePendingLineups) {
        let updatedSets = 0;
        for (const match of session.matches) {
          const side: 'A' | 'B' | null = match.teamAId === teamId ? 'A' : match.teamBId === teamId ? 'B' : null;
          if (!side) continue;
          for (const set of match.sets) {
            if (set.played || isPlayedSet(set)) continue;
            const opposing = side === 'A' ? set.lineupB : set.lineupA;
            const next = newRoster.filter((id) => !opposing.includes(id));
            if (next.length === 0) continue;
            const current = side === 'A' ? set.lineupA : set.lineupB;
            if (current.length === next.length && current.every((id, i) => id === next[i])) continue;
            if (side === 'A') set.lineupA = next;
            else set.lineupB = next;
            updatedSets += 1;
          }
        }
        if (updatedSets > 0) {
          changes.push({
            label: 'Alineaciones pendientes actualizadas',
            before: '—',
            after: `${updatedSets} set${updatedSets === 1 ? '' : 's'}`,
          });
          session.matches.forEach((m) => {
            if (m.teamAId === teamId || m.teamBId === teamId) m.updatedAt = nowIso();
          });
        }
      }

      appendIncident(
        session,
        'team_updated',
        `Se modificó la plantilla de «${newName}»: ${parts.join('; ') || 'sin cambios'}.`,
        {
          people: [...added, ...removed].map((id) => session.participants.find((p) => p.playerId === id)?.name ?? 'Jugador'),
          playerIds: [...added, ...removed],
          changes,
        }
      );
    }
    await db.sessions.put(session);
    return team;
  });
}

export async function deleteTeam(sessionId: string, teamId: string): Promise<void> {
  await db.transaction('rw', db.sessions, async () => {
    const session = await loadSession(sessionId);
    const team = session.teams.find((t) => t.id === teamId);
    assert(team, 'Equipo no encontrado.');
    const usedIn = session.matches.filter((m) => m.teamAId === teamId || m.teamBId === teamId);
    if (usedIn.length > 0) {
      throw new Error(
        `No se puede eliminar «${team.name}»: participa en ${usedIn.length} partido(s). Elimina o ajusta esos partidos primero.`
      );
    }
    session.teams = session.teams.filter((t) => t.id !== teamId);
    appendIncident(session, 'team_removed', `Se eliminó el equipo «${team.name}».`, {
      changes: [{ label: 'Equipo eliminado', before: `${team.name} (${team.playerIds.length} jugadores)`, after: '—' }],
    });
    await db.sessions.put(session);
  });
}

/**
 * Guarda los equipos generados aleatoriamente.
 * - Los equipos actuales que no se usan en partidos se reemplazan.
 * - Los que sí participan en partidos se conservan y los nuevos se agregan.
 */
export async function saveGeneratedTeams(
  sessionId: string,
  drafts: GeneratedTeamDraft[]
): Promise<SessionTeam[]> {
  return db.transaction('rw', db.sessions, async () => {
    const session = await loadSession(sessionId);
    if (drafts.length < 2) throw new Error('Se necesitan al menos dos equipos.');
    for (const d of drafts) {
      const err = validateTeamRoster(session, d.playerIds);
      if (err) throw new Error(err);
    }
    const usedNames = new Set<string>();
    for (const d of drafts) {
      const base = cleanName(d.name).toUpperCase() || 'EQUIPO';
      if (base.length > 30) throw new Error('El nombre del equipo no puede superar los 30 caracteres.');
      const norm = normalizeName(base);
      if (usedNames.has(norm)) throw new Error(`Hay dos equipos con el nombre «${base}».`);
      usedNames.add(norm);
    }

    const usedInMatches = (teamId: string) =>
      session.matches.some((m) => m.teamAId === teamId || m.teamBId === teamId);

    const kept = session.teams.filter((t) => usedInMatches(t.id));
    const removed = session.teams.filter((t) => !usedInMatches(t.id));

    const keptNameSet = new Set(kept.map((t) => normalizeName(t.name)));
    const keptColorUsed = new Set(kept.map((t) => t.colorIndex % TEAM_COLORS.length));

    const newTeams: SessionTeam[] = [];
    for (let i = 0; i < drafts.length; i++) {
      const d = drafts[i];
      let name = cleanName(d.name).toUpperCase() || 'EQUIPO';
      if (keptNameSet.has(normalizeName(name))) {
        let suffix = 2;
        while (keptNameSet.has(normalizeName(`${name} (${suffix})`))) suffix += 1;
        name = `${name} (${suffix})`;
      }
      keptNameSet.add(normalizeName(name));
      let colorIndex = d.colorIndex % TEAM_COLORS.length;
      if (keptColorUsed.has(colorIndex)) {
        for (let c = 0; c < TEAM_COLORS.length; c++) {
          if (!keptColorUsed.has(c)) {
            colorIndex = c;
            break;
          }
        }
      }
      keptColorUsed.add(colorIndex);

      const team: SessionTeam = {
        id: newId('team'),
        name,
        colorIndex,
        playerIds: Array.from(new Set(d.playerIds)),
        createdAt: nowIso(),
        source: 'random',
      };
      newTeams.push(team);
    }

    session.teams = [...kept, ...newTeams];
    const modeLabel = 'aleatorio';
    const changes: IncidentChange[] = [];
    if (removed.length > 0) {
      changes.push({ label: 'Equipos reemplazados', before: removed.map((t) => t.name).join(', '), after: '—' });
    }
    changes.push({ label: 'Equipos nuevos', before: '—', after: newTeams.map((t) => t.name).join(', ') });
    appendIncident(
      session,
      'teams_generated',
      `Se generaron ${newTeams.length} equipos (${modeLabel}): ${newTeams.map((t) => t.name).join(', ')}.`,
      { changes }
    );
    await db.sessions.put(session);
    return newTeams;
  });
}
