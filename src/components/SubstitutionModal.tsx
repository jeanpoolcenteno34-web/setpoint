import { ArrowLeftRight, TriangleAlert, UserPlus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { cleanName, findSimilarPlayers } from '../domain/names';
import { teamColor } from '../domain/teams';
import type { Player, Session } from '../domain/types';
import { makeSubstitution } from '../services/matchService';
import { addExistingParticipants, addNewPlayerToSession } from '../services/participantService';
import { usePlayers } from '../ui/hooks';
import { useToast } from '../ui/feedback';
import { InlineNote } from '../ui/components';
import { Modal } from '../ui/Modal';

export function SubstitutionModal({
  open,
  onClose,
  session,
  initialMatchId,
  initialSetId,
}: {
  open: boolean;
  onClose: () => void;
  session: Session;
  initialMatchId?: string;
  initialSetId?: string;
}) {
  const { success } = useToast();
  const players = usePlayers();

  const [matchId, setMatchId] = useState('');
  const [setId, setSetId] = useState('');
  const [side, setSide] = useState<'A' | 'B'>('A');
  const [outId, setOutId] = useState('');
  const [inId, setInId] = useState('');
  const [note, setNote] = useState('');
  const [applyPending, setApplyPending] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [newMode, setNewMode] = useState(false);
  const [newName, setNewName] = useState('');
  const [newError, setNewError] = useState<string | null>(null);
  const [newBusy, setNewBusy] = useState(false);
  const [pendingSimilar, setPendingSimilar] = useState<Player | null>(null);

  const defaultSetFor = (mId: string, preferredSetId?: string) => {
    const m = session.matches.find((x) => x.id === mId);
    if (!m) return { setId: '', side: 'A' as 'A' | 'B' };
    const preferred = preferredSetId ? m.sets.find((s) => s.id === preferredSetId) : undefined;
    const target = preferred ?? m.sets.find((s) => !s.played) ?? m.sets[m.sets.length - 1];
    if (!target) return { setId: '', side: 'A' as 'A' | 'B' };
    return { setId: target.id, side: target.lineupA.length > 0 ? ('A' as const) : ('B' as const) };
  };

  useEffect(() => {
    if (!open) return;
    const mId =
      initialMatchId && session.matches.some((m) => m.id === initialMatchId)
        ? initialMatchId
        : session.matches[0]?.id ?? '';
    const def = defaultSetFor(mId, initialMatchId ? initialSetId : undefined);
    setMatchId(mId);
    setSetId(def.setId);
    setSide(def.side);
    setOutId('');
    setInId('');
    setNote('');
    setApplyPending(true);
    setError(null);
    setBusy(false);
    setNewMode(false);
    setNewName('');
    setNewError(null);
    setPendingSimilar(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialMatchId, initialSetId, session.id]);

  const match = session.matches.find((m) => m.id === matchId);
  const set = match?.sets.find((s) => s.id === setId);
  const teamA = match ? session.teams.find((t) => t.id === match.teamAId) : undefined;
  const teamB = match ? session.teams.find((t) => t.id === match.teamBId) : undefined;
  const team = side === 'A' ? teamA : teamB;
  const otherTeam = side === 'A' ? teamB : teamA;
  const color = teamColor(team?.colorIndex ?? (side === 'A' ? 0 : 1));

  const lineup = set ? (side === 'A' ? set.lineupA : set.lineupB) : [];
  const opposing = set ? (side === 'A' ? set.lineupB : set.lineupA) : [];
  const outOptions = lineup.map((pid) => ({
    id: pid,
    name: session.participants.find((p) => p.playerId === pid)?.name ?? 'Jugador',
  }));
  const inOptions = useMemo(
    () =>
      session.participants
        .filter((p) => set && !set.lineupA.includes(p.playerId) && !set.lineupB.includes(p.playerId))
        .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [session.participants, set]
  );

  const outP = session.participants.find((p) => p.playerId === outId);
  const inP = session.participants.find((p) => p.playerId === inId);
  const rentalImpact = Boolean(outP && inP && outP.pays !== inP.pays);

  const handleMatchChange = (nextMatchId: string) => {
    setMatchId(nextMatchId);
    const def = defaultSetFor(nextMatchId);
    setSetId(def.setId);
    setSide(def.side);
    setOutId('');
    setInId('');
    setError(null);
  };

  const handleSetChange = (nextSetId: string) => {
    setSetId(nextSetId);
    const m = session.matches.find((x) => x.id === matchId);
    const s = m?.sets.find((x) => x.id === nextSetId);
    setSide(s && s.lineupA.length === 0 && s.lineupB.length > 0 ? 'B' : 'A');
    setOutId('');
    setInId('');
    setError(null);
  };

  const handleSideChange = (next: 'A' | 'B') => {
    setSide(next);
    setOutId('');
    setInId('');
  };

  const attachExisting = async (player: Player) => {
    const participant = session.participants.find((p) => p.playerId === player.id);
    if (participant && set) {
      if (set.lineupA.includes(player.id) || set.lineupB.includes(player.id)) {
        setNewError(`${player.name} ya está en este set (en uno de los equipos).`);
        return;
      }
      setInId(player.id);
    } else {
      await addExistingParticipants(session.id, [player.id]);
      setInId(player.id);
      success(`${player.name} se agregó a la sesión.`);
    }
    setNewMode(false);
    setNewName('');
    setNewError(null);
    setPendingSimilar(null);
  };

  const handleNewPerson = async (allowSimilar = false) => {
    const clean = cleanName(newName);
    if (clean.length < 2) {
      setNewError('Escribe el nombre de la persona (mínimo 2 caracteres).');
      return;
    }
    if (!players) {
      setNewError('Cargando jugadores, intenta de nuevo en un momento.');
      return;
    }
    const res = findSimilarPlayers(clean, players);
    if (res.exact) {
      try {
        await attachExisting(res.exact);
      } catch (e) {
        setNewError(e instanceof Error ? e.message : 'No se pudo agregar a la persona.');
      }
      return;
    }
    if (res.similar.length > 0 && !allowSimilar) {
      setPendingSimilar(res.similar[0]);
      return;
    }
    setNewBusy(true);
    setNewError(null);
    try {
      const { player } = await addNewPlayerToSession(session.id, clean, { allowSimilar });
      setInId(player.id);
      success(`${player.name} se registró y agregó a la sesión.`);
      setNewMode(false);
      setNewName('');
      setPendingSimilar(null);
    } catch (e) {
      setNewError(e instanceof Error ? e.message : 'No se pudo crear a la persona.');
    } finally {
      setNewBusy(false);
    }
  };

  const submit = async () => {
    setError(null);
    if (!match || !set) {
      setError('Selecciona un partido y un set.');
      return;
    }
    if (!outId) {
      setError('Selecciona al jugador que sale.');
      return;
    }
    if (!inId) {
      setError('Selecciona al jugador que entra.');
      return;
    }
    setBusy(true);
    try {
      const result = await makeSubstitution(session.id, {
        matchId: match.id,
        setId: set.id,
        side,
        playerOutId: outId,
        playerInId: inId,
        note: note.trim() || undefined,
        applyToPending: applyPending,
      });
      success(
        `Cambio registrado en ${result.teamName}: sale ${outP?.name ?? '—'}, entra ${inP?.name ?? '—'}.` +
          (result.appliedToPendingCount > 0
            ? ` Se actualizaron ${result.appliedToPendingCount} set${result.appliedToPendingCount === 1 ? '' : 's'} pendiente${result.appliedToPendingCount === 1 ? '' : 's'}.`
            : '')
      );
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo registrar el cambio.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Realizar cambio"
      subtitle="Registra quién sale y quién entra en un set. Queda guardado en Incidencias."
      footer={
        session.matches.length > 0 ? (
          <>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
              Cancelar
            </button>
            <button type="button" className="btn btn-primary" onClick={submit} disabled={busy || !outId || !inId}>
              <ArrowLeftRight size={17} /> {busy ? 'Registrando…' : 'Realizar cambio'}
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-secondary btn-block" onClick={onClose}>
            Entendido
          </button>
        )
      }
    >
      {session.matches.length === 0 ? (
        <InlineNote tone="info" icon={<TriangleAlert size={18} />}>
          Aún no hay partidos en esta sesión. Crea un partido (con sus equipos y sets) para poder registrar cambios.
        </InlineNote>
      ) : (
        <div className="form-stack">
          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="sub-match">Partido</label>
              <select id="sub-match" className="input" value={matchId} onChange={(e) => handleMatchChange(e.target.value)}>
                {session.matches.map((m) => {
                  const a = session.teams.find((t) => t.id === m.teamAId)?.name ?? 'Equipo A';
                  const b = session.teams.find((t) => t.id === m.teamBId)?.name ?? 'Equipo B';
                  return (
                    <option key={m.id} value={m.id}>
                      {m.name} · {a} vs {b}
                    </option>
                  );
                })}
              </select>
            </div>
            <div className="field">
              <label htmlFor="sub-set">Set</label>
              <select id="sub-set" className="input" value={setId} onChange={(e) => handleSetChange(e.target.value)}>
                {(match?.sets ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    Set {s.number} · {s.played ? `Finalizado (${s.scoreA}–${s.scoreB})` : 'Pendiente'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <span className="field-label">Equipo</span>
            <div className="side-toggle" role="group" aria-label="Equipo del cambio">
              {(['A', 'B'] as const).map((s) => {
                const t = s === 'A' ? teamA : teamB;
                const c = teamColor(t?.colorIndex ?? (s === 'A' ? 0 : 1));
                return (
                  <button
                    key={s}
                    type="button"
                    className={`side-toggle-btn${side === s ? ' is-active' : ''}`}
                    style={side === s ? { background: c.soft, color: c.text, borderColor: c.solid } : undefined}
                    onClick={() => handleSideChange(s)}
                    aria-pressed={side === s}
                  >
                    <span className="team-dot" style={{ background: c.solid }} />
                    {t?.name ?? `Equipo ${s}`}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="sub-out">Sale</label>
              <select
                id="sub-out"
                className="input"
                value={outId}
                onChange={(e) => {
                  setOutId(e.target.value);
                  setError(null);
                }}
              >
                <option value="">Selecciona…</option>
                {outOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
              {outOptions.length === 0 && <p className="field-hint">Sin jugadores en la alineación de este equipo.</p>}
            </div>
            <div className="field">
              <label htmlFor="sub-in">Entra</label>
              <select
                id="sub-in"
                className="input"
                value={inId}
                onChange={(e) => {
                  setInId(e.target.value);
                  setError(null);
                }}
              >
                <option value="">Selecciona…</option>
                {inOptions.map((p) => (
                  <option key={p.playerId} value={p.playerId}>
                    {p.name}
                    {p.leftAt ? ' (retirado)' : ''}
                  </option>
                ))}
              </select>
              {inOptions.length === 0 && !newMode && (
                <p className="field-hint">
                  Todos los participantes ya están en este set. Puedes agregar a una persona nueva.
                </p>
              )}
            </div>
          </div>

          {inId && !inOptions.some((p) => p.playerId === inId) && inP && (
            <p className="field-hint">Seleccionado: {inP.name}</p>
          )}

          {!newMode ? (
            <button type="button" className="link-btn" onClick={() => setNewMode(true)}>
              <UserPlus size={16} /> ¿Llega alguien nuevo? Agregar persona a la sesión
            </button>
          ) : (
            <div className="inline-new-person">
              <span className="field-label">Persona nueva (se registra como jugador y se agrega a la sesión)</span>
              <div className="inline-form-row">
                <input
                  className="input"
                  placeholder="Nombre y apellido"
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    setNewError(null);
                    setPendingSimilar(null);
                  }}
                  maxLength={48}
                  autoFocus
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleNewPerson(false)}
                  disabled={newBusy || newName.trim().length < 2}
                >
                  {newBusy ? 'Agregando…' : 'Agregar'}
                </button>
              </div>
              {pendingSimilar && (
                <InlineNote tone="warning" icon={<TriangleAlert size={18} />}>
                  <span>
                    El nombre se parece a <strong>{pendingSimilar.name}</strong>, que ya está registrado.
                  </span>
                  <div className="note-action note-action-row">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => attachExisting(pendingSimilar)}>
                      Es la misma persona
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleNewPerson(true)}
                      disabled={newBusy}
                    >
                      Es otra persona
                    </button>
                  </div>
                </InlineNote>
              )}
              {newError && (
                <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
                  {newError}
                </InlineNote>
              )}
              <div>
                <button
                  type="button"
                  className="link-btn muted-link"
                  onClick={() => {
                    setNewMode(false);
                    setNewName('');
                    setNewError(null);
                    setPendingSimilar(null);
                  }}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {rentalImpact && outP && inP && (
            <InlineNote tone="warning" icon={<TriangleAlert size={18} />}>
              <strong>Esto afecta la distribución del alquiler:</strong> {outP.name} {outP.pays ? 'sí aporta a la cancha' : 'no aporta a la cancha'} y{' '}
              {inP.name} {inP.pays ? 'sí aporta' : 'no aporta'}. Se registrará una incidencia; luego podrás corregir los
              responsables en Aportes.
            </InlineNote>
          )}

          {set && opposing.length === 0 && (
            <p className="field-hint">Nota: el equipo contrario no tiene alineación en este set.</p>
          )}

          <div className="field">
            <label htmlFor="sub-note">Observación (opcional)</label>
            <input
              id="sub-note"
              className="input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej.: entra por cansancio, lesión leve…"
              maxLength={140}
            />
          </div>

          <label className="check-row">
            <input
              type="checkbox"
              checked={applyPending}
              onChange={(e) => setApplyPending(e.target.checked)}
            />
            <span>
              Actualizar también los sets posteriores pendientes de este partido
              {set && match && (
                <small>
                  {' '}
                  (solo sets después del Set {set.number} que aún no tienen resultado)
                </small>
              )}
            </span>
          </label>

          {error && (
            <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
              {error}
            </InlineNote>
          )}

          {team && (
            <p className="field-hint" style={{ color: color.text }}>
              Alineación actual de {team.name}: {outOptions.map((o) => o.name).join(', ') || '—'}
              {otherTeam ? ` · ${otherTeam.name}: ${opposing.map((id) => session.participants.find((p) => p.playerId === id)?.name ?? 'Jugador').join(', ') || '—'}` : ''}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
