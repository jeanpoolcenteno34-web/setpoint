import { ArrowLeftRight, TriangleAlert, Users } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Session } from '../domain/types';
import { validateLineups, validateMatchRosters } from '../domain/validation';
import { createMatch } from '../services/matchService';
import { InlineNote, TeamPill } from '../ui/components';
import { useToast } from '../ui/feedback';
import { Modal } from '../ui/Modal';

/**
 * Crear partido, versión simple: solo se eligen los dos equipos.
 * El nombre (PARTIDO N), la fecha/hora (ahora) y el set único (1) son automáticos.
 * Si se necesita otro set, se agrega después desde el detalle del partido.
 */
export function NewMatchModal({
  open,
  onClose,
  session,
}: {
  open: boolean;
  onClose: () => void;
  session: Session;
}) {
  const navigate = useNavigate();
  const { success } = useToast();

  const [teamAId, setTeamAId] = useState('');
  const [teamBId, setTeamBId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const teams = session.teams;

  useEffect(() => {
    if (!open) return;
    setTeamAId(teams[0]?.id ?? '');
    setTeamBId(teams[1]?.id ?? '');
    setError(null);
    setBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, session.id]);

  const teamA = teams.find((t) => t.id === teamAId);
  const teamB = teams.find((t) => t.id === teamBId);

  const liveError = useMemo(() => {
    if (!teamAId || !teamBId) return null;
    const roster = validateMatchRosters(session, teamAId, teamBId);
    if (roster) return roster;
    return validateLineups(session, teamA?.playerIds ?? [], teamB?.playerIds ?? []);
  }, [session, teamAId, teamBId, teamA, teamB]);

  const swapSides = () => {
    setTeamAId(teamBId);
    setTeamBId(teamAId);
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!teamAId || !teamBId) {
      setError('Elige los dos equipos.');
      return;
    }
    if (liveError) {
      setError(liveError);
      return;
    }
    setBusy(true);
    try {
      const match = await createMatch(session.id, {
        name: `PARTIDO ${session.matches.length + 1}`,
        scheduledAt: new Date().toISOString(),
        teamAId,
        teamBId,
        setsCount: 1,
      });
      success(`«${match.name}» creado. Toca el equipo que gane el set.`);
      onClose();
      navigate(`/sesion/${session.id}/partido/${match.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el partido.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nuevo partido"
      subtitle="Elige los dos equipos. El set se crea listo para marcar quién gana."
      size="md"
      footer={
        teams.length >= 2 ? (
          <>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
              Cancelar
            </button>
            <button type="submit" form="new-match-form" className="btn btn-primary" disabled={busy || Boolean(liveError)}>
              {busy ? 'Creando…' : 'Crear partido'}
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-secondary btn-block" onClick={onClose}>
            Cerrar
          </button>
        )
      }
    >
      {teams.length < 2 ? (
        <InlineNote tone="info" icon={<Users size={18} />}>
          Necesitas al menos dos equipos para crear un partido.{' '}
          <Link to={`/sesion/${session.id}/equipos`} className="text-link" onClick={onClose}>
            Ir a Equipos
          </Link>
          .
        </InlineNote>
      ) : (
        <form id="new-match-form" className="form-stack" onSubmit={submit}>
          <div className="field">
            <span className="field-label">¿Quiénes juegan?</span>
            <div className="versus-picker">
              <div className="field">
                <label htmlFor="nm-team-a" className="field-mini-label">
                  Equipo 1
                </label>
                <select
                  id="nm-team-a"
                  className="input"
                  value={teamAId}
                  onChange={(e) => {
                    setTeamAId(e.target.value);
                    setError(null);
                  }}
                >
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} · {t.playerIds.length} jug.
                    </option>
                  ))}
                </select>
              </div>
              <button type="button" className="icon-btn swap-btn" onClick={swapSides} aria-label="Intercambiar equipos">
                <ArrowLeftRight size={18} />
              </button>
              <div className="field">
                <label htmlFor="nm-team-b" className="field-mini-label">
                  Equipo 2
                </label>
                <select
                  id="nm-team-b"
                  className="input"
                  value={teamBId}
                  onChange={(e) => {
                    setTeamBId(e.target.value);
                    setError(null);
                  }}
                >
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} · {t.playerIds.length} jug.
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {teamA && teamB && !liveError && (
              <div className="versus-preview">
                <TeamPill name={teamA.name} colorIndex={teamA.colorIndex} size="sm" />
                <span className="versus-word">VS</span>
                <TeamPill name={teamB.name} colorIndex={teamB.colorIndex} size="sm" />
              </div>
            )}
            {liveError && (
              <InlineNote tone="warning" icon={<TriangleAlert size={18} />}>
                {liveError}
              </InlineNote>
            )}
            <p className="field-hint">Si hay 3 equipos, crea partidos por turnos: este partido es solo entre estos dos.</p>
          </div>

          {error && (
            <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
              {error}
            </InlineNote>
          )}
        </form>
      )}
    </Modal>
  );
}
