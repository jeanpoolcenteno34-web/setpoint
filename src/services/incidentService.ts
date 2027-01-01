import { db } from '../db/db';
import type { Incident } from '../domain/types';
import { assert, newId, nowIso } from './common';

export async function addManualIncident(sessionId: string, text: string): Promise<void> {
  const clean = text.replace(/\r/g, '').trim();
  assert(clean.length >= 2, 'Escribe una observación un poco más descriptiva.');
  assert(clean.length <= 1000, 'La observación no puede superar los 1000 caracteres.');
  await db.transaction('rw', db.sessions, async () => {
    const session = await db.sessions.get(sessionId);
    assert(session, 'Sesión no encontrada.');
    const incident: Incident = {
      id: newId('inc'),
      at: nowIso(),
      type: 'manual',
      description: clean,
      manual: true,
    };
    session.incidents.push(incident);
    session.updatedAt = nowIso();
    await db.sessions.put(session);
  });
}

export async function deleteManualIncident(sessionId: string, incidentId: string): Promise<void> {
  await db.transaction('rw', db.sessions, async () => {
    const session = await db.sessions.get(sessionId);
    assert(session, 'Sesión no encontrada.');
    const inc = session.incidents.find((i) => i.id === incidentId);
    assert(inc, 'Incidencia no encontrada.');
    assert(inc.manual, 'Las incidencias automáticas no se pueden eliminar.');
    session.incidents = session.incidents.filter((i) => i.id !== incidentId);
    session.updatedAt = nowIso();
    await db.sessions.put(session);
  });
}
