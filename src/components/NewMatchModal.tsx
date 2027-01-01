import { ArrowLeftRight, TriangleAlert, Users } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { atTimeOnDate, fromDateTimeLocalValue, toDateTimeLocalValue } from '../domain/dates';
import type { Session } from '../domain/types';
import { validateLineups, validateMatchRosters } from '../domain/validation';
import { createMatch } from '../services/matchService';
import { InlineNote, Stepper, TeamPill } from '../ui/components';
import { useToast } from '../ui/feedback';
import { Modal } from '../ui/Modal';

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

  const [name, setName] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [teamAId, setTeamAId] = useState('');
  const [teamBId, setTeamBId] = useState('');
  const [setsCount, setSetsCount] = useState(2);
  const [observations, setObservations] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const teams = session.teams;

  useEffect(() => {
    if (!open) return;
    setName(`Partido ${session.matches.length + 1}`);
    setScheduledAt(toDateTimeLocalValue(atTimeOnDate(session.date)));
    setTeamAId(teams[0]?.id ?? '');
    setTeamBId(teams[1]?.id ?? '');
    setSetsCount(2);
    setObservations('');
    setError(null);
    setBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, session.id, session.matches.length, session.date]);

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
    if (!name.trim()) {
      setError('Escribe un nombre para el partido.');
      return;
    }
    if (!teamAId || !teamBId) {
      setError('Selecciona los dos equipos que jugarán.');
      return;
    }
    if (!scheduledAt) {
      setError('Indica la fecha y hora del partido.');
      return;
    }
    if (liveError) {
      setError(liveError);
      return;
    }
    setBusy(true);
    try {
      const match = await createMatch(session.id, {
        name: name.trim(),
        scheduledAt: fromDateTimeLocalValue(scheduledAt),
        teamAId,
        teamBId,
        setsCount,
        observations: observations.trim() || undefined,
      });
      success(`Partido «${match.name}» creado con ${match.sets.length} set${match.sets.length === 1 ? '' : 's'}.`);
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
      subtitle="Cada set se crea pendiente con la alineación actual de cada equipo."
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
          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="nm-name">Nombre del partido</label>
              <input
                id="nm-name"
                className="input"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
                maxLength={50}
                placeholder="Ej.: Partido 1"
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="nm-when">Fecha y hora</label>
              <input
                id="nm-when"
                className="input"
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => {
                  setScheduledAt(e.target.value);
                  setError(null);
                }}
              />
            </div>
          </div>

          <div className="field">
            <span className="field-label">Equipos enfrentados</span>
            <div className="versus-picker">
              <div className="field">
                <label htmlFor="nm-team-a" className="field-mini-label">
                  Equipo A (lado izquierdo)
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
                  Equipo B (lado derecho)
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
                <span className="versus-word">vs</span>
                <TeamPill name={teamB.name} colorIndex={teamB.colorIndex} size="sm" />
              </div>
            )}
            {liveError && (
              <InlineNote tone="warning" icon={<TriangleAlert size={18} />}>
                {liveError}
              </InlineNote>
            )}
          </div>

          <div className="form-grid-2">
            <div className="field">
              <span className="field-label">Cantidad de sets</span>
              <Stepper value={setsCount} onChange={setSetsCount} min={1} max={9} ariaLabel="Cantidad de sets" />
              <p className="field-hint">Puedes agregar o quitar sets después desde el detalle del partido.</p>
            </div>
            <div className="field">
              <label htmlFor="nm-obs">Observaciones (opcional)</label>
              <textarea
                id="nm-obs"
                className="input textarea"
                rows={2}
                maxLength={300}
                value={observations}
                onChange={(e) => setObservations(e.target.value)}
                placeholder="Ej.: cancha 2, arbitraje…"
              />
            </div>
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
