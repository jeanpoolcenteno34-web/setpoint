import { Check, TriangleAlert, Users } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { teamColor, teamDefaultName } from '../domain/teams';
import type { Session, SessionTeam } from '../domain/types';
import { createTeam, updateTeam } from '../services/teamService';
import { InlineNote, PlayerAvatar } from '../ui/components';
import { useToast } from '../ui/feedback';
import { Modal } from '../ui/Modal';

export function TeamEditorModal({
  open,
  onClose,
  session,
  team,
  defaultName,
}: {
  open: boolean;
  onClose: () => void;
  session: Session;
  team: SessionTeam | null;
  defaultName?: string;
}) {
  const { success } = useToast();
  const isEdit = Boolean(team);

  const [name, setName] = useState('');
  const [roster, setRoster] = useState<Set<string>>(new Set());
  const [updatePending, setUpdatePending] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (team) {
      setName(team.name);
      setRoster(new Set(team.playerIds));
    } else {
      setName(defaultName ?? teamDefaultName(session.teams.length));
      setRoster(new Set());
    }
    setUpdatePending(true);
    setError(null);
    setBusy(false);
  }, [open, team, defaultName, session.teams.length]);

  const usedInPendingMatch = useMemo(() => {
    if (!team) return false;
    return session.matches.some(
      (m) => (m.teamAId === team.id || m.teamBId === team.id) && m.sets.some((s) => !s.played)
    );
  }, [session.matches, team]);

  const color = teamColor(team?.colorIndex ?? session.teams.length);

  const toggle = (id: string) => {
    setRoster((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const clean = name.trim();
    if (clean.length < 1) {
      setError('Escribe un nombre para el equipo.');
      return;
    }
    const ids = session.participants.filter((p) => roster.has(p.playerId)).map((p) => p.playerId);
    if (ids.length === 0) {
      setError('Selecciona al menos un jugador para el equipo.');
      return;
    }
    setBusy(true);
    try {
      if (team) {
        await updateTeam(session.id, team.id, { name: clean, playerIds: ids }, { updatePendingLineups: updatePending });
        success(`Equipo «${clean}» actualizado.`);
      } else {
        await createTeam(session.id, { name: clean, playerIds: ids, source: 'manual' });
        success(`Equipo «${clean}» creado.`);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el equipo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Editar equipo' : 'Nuevo equipo'}
      subtitle={
        isEdit
          ? 'Puedes cambiar el nombre y la plantilla. Los cambios quedan en Incidencias.'
          : 'Elige un nombre y los jugadores que formarán el equipo.'
      }
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="submit" form="team-editor-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Guardando…' : isEdit ? 'Guardar equipo' : 'Crear equipo'}
          </button>
        </>
      }
    >
      <form id="team-editor-form" className="form-stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor="team-name">Nombre del equipo</label>
          <div className="team-name-row">
            <span className="team-color-preview" style={{ background: color.solid }} aria-hidden="true" />
            <input
              id="team-name"
              className="input"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              maxLength={30}
              placeholder="Ej.: Las Panteras"
              autoComplete="off"
            />
          </div>
        </div>

        <div className="field">
          <span className="field-label">
            Jugadores ({roster.size} de {session.participants.length})
          </span>
          {session.participants.length === 0 ? (
            <InlineNote tone="info" icon={<Users size={18} />}>
              Primero agrega participantes en la pestaña «Aportes».
            </InlineNote>
          ) : (
            <>
              <div className="list-toolbar">
                <span className="muted small">Toca para incluir o quitar jugadores.</span>
                <div className="btn-row">
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() =>
                      setRoster(
                        new Set(
                          session.participants
                            .filter((p) => !session.teams.some((t) => t.id !== team?.id && t.playerIds.includes(p.playerId)))
                            .map((p) => p.playerId)
                        )
                      )
                    }
                  >
                    Todos
                  </button>
                  <button type="button" className="link-btn" onClick={() => setRoster(new Set())}>
                    Ninguno
                  </button>
                </div>
              </div>
              <ul className="pick-grid">
                {session.participants.map((p) => {
                  const selected = roster.has(p.playerId);
                  const otherTeam = session.teams.find((t) => t.id !== team?.id && t.playerIds.includes(p.playerId));
                  return (
                    <li key={p.playerId}>
                      <button
                        type="button"
                        className={`pick-item${selected ? ' is-selected' : ''}`}
                        onClick={() => toggle(p.playerId)}
                        aria-pressed={selected}
                      >
                        <span className={`pick-check${selected ? ' is-on' : ''}`} aria-hidden="true">
                          {selected && <Check size={14} />}
                        </span>
                        <PlayerAvatar name={p.name} size="xs" />
                        <span className="pick-name">
                          {p.name}
                          {otherTeam && <small> · también en {otherTeam.name}</small>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>

        {isEdit && usedInPendingMatch && (
          <label className="check-row">
            <input type="checkbox" checked={updatePending} onChange={(e) => setUpdatePending(e.target.checked)} />
            <span>
              Actualizar las alineaciones pendientes de los partidos de este equipo
              <small> Los sets ya jugados nunca se modifican.</small>
            </span>
          </label>
        )}

        {error && (
          <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
            {error}
          </InlineNote>
        )}
      </form>
    </Modal>
  );
}
