import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  ChevronDown,
  Pencil,
  Plus,
  Save,
  Swords,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { SubstitutionModal } from '../components/SubstitutionModal';
import { formatDateTime, fromDateTimeLocalValue, formatTime, toDateTimeLocalValue } from '../domain/dates';
import { getPlayedSets, isPlayedSet, matchOutcome, setHasScore, setWinnerSide } from '../domain/stats';
import { teamColor } from '../domain/teams';
import type { Match, MatchSet, Session, SessionTeam } from '../domain/types';
import { validateLineups, validateSetScore } from '../domain/validation';
import { addSet, deleteMatch, deleteSet, saveSetOutcome, updateLineup, updateMatchInfo } from '../services/matchService';
import { EmptyState, InlineNote, LoadingBlock, PlayerAvatar } from '../ui/components';
import { useConfirm, useToast } from '../ui/feedback';
import { useSession } from '../ui/hooks';
import { Modal } from '../ui/Modal';

/* ---------------------------- Editar partido ---------------------------- */

function EditMatchModal({
  open,
  onClose,
  session,
  match,
}: {
  open: boolean;
  onClose: () => void;
  session: Session;
  match: Match;
}) {
  const { success } = useToast();
  const [name, setName] = useState(match.name);
  const [when, setWhen] = useState(toDateTimeLocalValue(match.scheduledAt));
  const [observations, setObservations] = useState(match.observations ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(match.name);
    setWhen(toDateTimeLocalValue(match.scheduledAt));
    setObservations(match.observations ?? '');
    setError(null);
    setBusy(false);
  }, [open, match.name, match.scheduledAt, match.observations]);

  const changed =
    name.trim() !== match.name || when !== toDateTimeLocalValue(match.scheduledAt) || observations.trim() !== (match.observations ?? '');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('El partido necesita un nombre.');
      return;
    }
    if (!when) {
      setError('Indica la fecha y hora del partido.');
      return;
    }
    setBusy(true);
    try {
      await updateMatchInfo(session.id, match.id, {
        name: name.trim(),
        scheduledAt: fromDateTimeLocalValue(when),
        observations,
      });
      success('Datos del partido actualizados.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el partido.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Editar partido"
      subtitle="Los cambios quedan registrados en Incidencias."
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="submit" form="edit-match-form" className="btn btn-primary" disabled={busy || !changed}>
            {busy ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </>
      }
    >
      <form id="edit-match-form" className="form-stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor="em-name">Nombre del partido</label>
          <input
            id="em-name"
            className="input"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            maxLength={50}
          />
        </div>
        <div className="field">
          <label htmlFor="em-when">Fecha y hora</label>
          <input
            id="em-when"
            className="input"
            type="datetime-local"
            value={when}
            onChange={(e) => {
              setWhen(e.target.value);
              setError(null);
            }}
          />
        </div>
        <div className="field">
          <label htmlFor="em-obs">Observaciones</label>
          <textarea
            id="em-obs"
            className="input textarea"
            rows={3}
            maxLength={300}
            value={observations}
            onChange={(e) => setObservations(e.target.value)}
            placeholder="Notas del partido…"
          />
        </div>
        <p className="field-hint">Los sets se agregan o eliminan individualmente desde el detalle del partido.</p>
        {error && (
          <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
            {error}
          </InlineNote>
        )}
      </form>
    </Modal>
  );
}

/* ---------------------------- Editar alineación ---------------------------- */

function LineupModal({
  open,
  onClose,
  session,
  match,
  set,
  side,
}: {
  open: boolean;
  onClose: () => void;
  session: Session;
  match: Match;
  set: MatchSet;
  side: 'A' | 'B';
}) {
  const { success } = useToast();
  const team = side === 'A' ? session.teams.find((t) => t.id === match.teamAId) : session.teams.find((t) => t.id === match.teamBId);
  const otherTeam = side === 'A' ? session.teams.find((t) => t.id === match.teamBId) : session.teams.find((t) => t.id === match.teamAId);
  const opposing = side === 'A' ? set.lineupB : set.lineupA;
  const current = side === 'A' ? set.lineupA : set.lineupB;

  const [selected, setSelected] = useState<Set<string>>(new Set(current));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSelected(new Set(current));
    setError(null);
    setBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, set.id, side]);

  const opposingSet = useMemo(() => new Set(opposing), [opposing]);
  const color = teamColor(team?.colorIndex ?? (side === 'A' ? 0 : 1));

  const toggle = (id: string) => {
    if (opposingSet.has(id)) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setError(null);
  };

  const useRoster = () => {
    setSelected(new Set((team?.playerIds ?? []).filter((id) => !opposingSet.has(id))));
    setError(null);
  };

  const submit = async () => {
    setError(null);
    if (selected.size === 0) {
      setError(`La alineación de ${team?.name ?? 'el equipo'} no puede estar vacía.`);
      return;
    }
    const ids = session.participants.filter((p) => selected.has(p.playerId)).map((p) => p.playerId);
    const nextA = side === 'A' ? ids : set.lineupA;
    const nextB = side === 'B' ? ids : set.lineupB;
    const err = validateLineups(session, nextA, nextB);
    if (err) {
      setError(err);
      return;
    }
    setBusy(true);
    try {
      await updateLineup(session.id, match.id, set.id, side, ids);
      success(`Alineación de ${team?.name ?? 'equipo'} actualizada en el Set ${set.number}.`);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo actualizar la alineación.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Alineación · ${team?.name ?? 'Equipo'}`}
      subtitle={`${match.name} · Set ${set.number}. Un jugador no puede estar en ambos equipos del mismo set.`}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void submit()} disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar alineación'}
          </button>
        </>
      }
    >
      <div className="form-stack">
        <div className="list-toolbar">
          <span className="muted small">
            {selected.size} jugador{selected.size === 1 ? '' : 'es'} en cancha
            {opposing.length > 0 && otherTeam ? ` · ${opposing.length} en ${otherTeam.name}` : ''}
          </span>
          <button type="button" className="link-btn" onClick={useRoster}>
            Usar plantilla del equipo
          </button>
        </div>

        <ul className="pick-list">
          {session.participants.map((p) => {
            const inOther = opposingSet.has(p.playerId);
            const isSel = selected.has(p.playerId);
            const inRoster = team?.playerIds.includes(p.playerId);
            return (
              <li key={p.playerId}>
                <button
                  type="button"
                  className={`pick-item${isSel ? ' is-selected' : ''}${inOther ? ' is-disabled' : ''}`}
                  onClick={() => toggle(p.playerId)}
                  aria-pressed={isSel}
                  disabled={inOther}
                  title={inOther ? `Está en la alineación de ${otherTeam?.name ?? 'el otro equipo'}` : undefined}
                >
                  <span className={`pick-check${isSel ? ' is-on' : ''}`} aria-hidden="true">
                    {isSel && <span className="pick-check-dot" />}
                  </span>
                  <PlayerAvatar name={p.name} size="xs" />
                  <span className="pick-name">
                    {p.name}
                    {inOther && <small> · en {otherTeam?.name ?? 'el otro equipo'}</small>}
                    {!inOther && !inRoster && <small> · fuera de la plantilla</small>}
                    {p.leftAt && <small> · retirado</small>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {error && (
          <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
            {error}
          </InlineNote>
        )}
        <p className="field-hint" style={{ color: color.text }}>
          La alineación se guarda solo para el Set {set.number}. Si el partido ya tenía resultado en este set, las
          estadísticas se recalculan con la nueva alineación.
        </p>
      </div>
    </Modal>
  );
}

/* --------------------------------- Set card --------------------------------- */

function SetCard({
  session,
  match,
  set,
  teamA,
  teamB,
  onEditLineup,
  onSubstitute,
}: {
  session: Session;
  match: Match;
  set: MatchSet;
  teamA?: SessionTeam;
  teamB?: SessionTeam;
  onEditLineup: (set: MatchSet, side: 'A' | 'B') => void;
  onSubstitute: (set: MatchSet) => void;
}) {
  const { success, error: toastError } = useToast();
  const confirm = useConfirm();

  const [aText, setAText] = useState(set.scoreA === null ? '' : String(set.scoreA));
  const [bText, setBText] = useState(set.scoreB === null ? '' : String(set.scoreB));
  const [winner, setWinner] = useState<'A' | 'B' | null>(setWinnerSide(set));
  const [showScore, setShowScore] = useState(setHasScore(set));
  const [localError, setLocalError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);

  useEffect(() => {
    setAText(set.scoreA === null ? '' : String(set.scoreA));
    setBText(set.scoreB === null ? '' : String(set.scoreB));
    setWinner(setWinnerSide(set));
    setShowScore(setHasScore(set));
    setLocalError(null);
  }, [set.scoreA, set.scoreB, set.winnerSide, set.id]);

  const played = isPlayedSet(set);
  const aNum = aText === '' ? null : Number(aText);
  const bNum = bText === '' ? null : Number(bText);
  const scoreComplete = aNum !== null && bNum !== null;
  const scoreValid = scoreComplete && validateSetScore(aNum as number, bNum as number) === null;
  const scoreWinner: 'A' | 'B' | null = scoreValid ? ((aNum as number) > (bNum as number) ? 'A' : 'B') : null;
  const effectiveWinner = showScore && scoreWinner ? scoreWinner : winner;
  const resultChanged =
    effectiveWinner !== setWinnerSide(set) ||
    (showScore ? aNum !== set.scoreA || bNum !== set.scoreB : set.scoreA !== null || set.scoreB !== null) ||
    !set.played;
  const winnerSide = played ? setWinnerSide(set) : null;

  const nameOf = (id: string) => session.participants.find((p) => p.playerId === id)?.name ?? 'Jugador';

  const save = async () => {
    setLocalError(null);
    if (showScore) {
      if (aNum === null || bNum === null) {
        setLocalError('Completa ambos puntos o usa solo el equipo ganador.');
        return;
      }
      const err = validateSetScore(aNum, bNum);
      if (err) {
        setLocalError(err);
        return;
      }
    } else if (!winner) {
      setLocalError('Selecciona el equipo que ganó el set.');
      return;
    }
    setBusy('save');
    try {
      await saveSetOutcome(session.id, match.id, set.id, {
        winnerSide: winner,
        scoreA: showScore ? aNum : null,
        scoreB: showScore ? bNum : null,
      });
      success(played ? `Resultado del Set ${set.number} corregido.` : `Set ${set.number} registrado.`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'No se pudo guardar el resultado.';
      setLocalError(msg);
      toastError(msg);
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    const ok = await confirm({
      title: `¿Eliminar el Set ${set.number}?`,
      message:
        played || set.substitutions.length > 0
          ? 'Este set tiene resultado o cambios registrados. Al eliminarlo se recalcularán las estadísticas del partido y los sets siguientes se renumerarán.'
          : 'Se quitará este set pendiente del partido. Los sets siguientes se renumerarán.',
      confirmLabel: 'Eliminar set',
      tone: 'danger',
    });
    if (!ok) return;
    setBusy('delete');
    try {
      await deleteSet(session.id, match.id, set.id);
      success(`Set ${set.number} eliminado.`);
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'No se pudo eliminar el set.');
    } finally {
      setBusy(null);
    }
  };

  const colorA = teamColor(teamA?.colorIndex ?? 0);
  const colorB = teamColor(teamB?.colorIndex ?? 1);

  return (
    <article className={`set-card${played ? ' is-played' : ''}`}>
      <header className="set-head">
        <div className="set-head-left">
          <h3 className="set-title">Set {set.number}</h3>
          <span className={`chip ${played ? 'chip-info' : 'chip-neutral'}`}>
            {played
              ? setHasScore(set)
                ? `Finalizado · ${set.scoreA}–${set.scoreB}`
                : `Finalizado · Ganó ${winnerSide === 'A' ? teamA?.name ?? 'A' : teamB?.name ?? 'B'}`
              : 'Pendiente'}
          </span>
          {winnerSide && (
            <span className="set-winner" style={{ color: winnerSide === 'A' ? colorA.text : colorB.text }}>
              Gana {winnerSide === 'A' ? teamA?.name ?? 'Equipo A' : teamB?.name ?? 'Equipo B'}
            </span>
          )}
        </div>
        <button
          type="button"
          className="icon-btn icon-btn-danger"
          onClick={() => void remove()}
          disabled={busy !== null}
          aria-label={`Eliminar Set ${set.number}`}
          title="Eliminar set"
        >
          <Trash2 size={17} />
        </button>
      </header>

      <div className="set-result-box">
        <span className="field-label">¿Quién ganó este set?</span>
        <div className="winner-pick">
          {(['A', 'B'] as const).map((side) => {
            const team = side === 'A' ? teamA : teamB;
            const color = side === 'A' ? colorA : colorB;
            const active = effectiveWinner === side;
            return (
              <button
                key={side}
                type="button"
                className={`winner-btn${active ? ' is-active' : ''}`}
                style={active ? { borderColor: color.solid, background: color.soft, color: color.text } : undefined}
                onClick={() => {
                  setWinner(side);
                  // Si había marcador, el nuevo ganador lo invalida: se guarda
                  // como set solo con ganador y se ocultan los puntos.
                  setShowScore(false);
                  setAText('');
                  setBText('');
                  setLocalError(null);
                }}
                aria-pressed={active}
              >
                <span className="team-dot" style={{ background: color.solid }} />
                <span className="winner-btn-name">{team?.name ?? `Equipo ${side}`}</span>
                {active && <Check size={17} className="winner-check" />}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="score-toggle"
          onClick={() => setShowScore((v) => !v)}
          aria-expanded={showScore}
        >
          <ChevronDown size={15} className={showScore ? 'is-open' : ''} />
          {showScore ? 'Ocultar marcador (opcional)' : 'Agregar marcador numérico (opcional)'}
        </button>

        {showScore && (
          <div className="set-score-row">
            <div className="set-score-team">
              <span className="set-team-name">
                <span className="team-dot" style={{ background: colorA.solid }} />
                {teamA?.name ?? 'Equipo A'}
              </span>
              <input
                className="score-input"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={2}
                value={aText}
                onChange={(e) => {
                  setAText(e.target.value.replace(/\D/g, '').slice(0, 2));
                  setLocalError(null);
                }}
                aria-label={`Marcador de ${teamA?.name ?? 'Equipo A'} en el Set ${set.number}`}
                placeholder="–"
              />
            </div>
            <span className="set-score-colon" aria-hidden="true">
              :
            </span>
            <div className="set-score-team is-right">
              <span className="set-team-name">
                {teamB?.name ?? 'Equipo B'}
                <span className="team-dot" style={{ background: colorB.solid }} />
              </span>
              <input
                className="score-input"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={2}
                value={bText}
                onChange={(e) => {
                  setBText(e.target.value.replace(/\D/g, '').slice(0, 2));
                  setLocalError(null);
                }}
                aria-label={`Marcador de ${teamB?.name ?? 'Equipo B'} en el Set ${set.number}`}
                placeholder="–"
              />
            </div>
          </div>
        )}

        <div className="set-save-row">
          <button
            type="button"
            className="btn btn-primary set-save-btn"
            onClick={() => void save()}
            disabled={busy !== null || !resultChanged || !effectiveWinner}
          >
            <Save size={16} />
            <span>
              {busy === 'save'
                ? 'Guardando…'
                : played
                  ? resultChanged
                    ? 'Guardar corrección'
                    : 'Resultado guardado'
                  : 'Guardar set'}
            </span>
          </button>
          {!showScore && (
            <span className="field-hint">Solo se guardará el equipo ganador, sin puntos.</span>
          )}
        </div>
      </div>

      {localError && (
        <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
          {localError}
        </InlineNote>
      )}

      <div className="set-lineups">
        {(['A', 'B'] as const).map((side) => {
          const team = side === 'A' ? teamA : teamB;
          const lineup = side === 'A' ? set.lineupA : set.lineupB;
          const color = side === 'A' ? colorA : colorB;
          return (
            <div key={side} className="lineup-box" style={{ borderColor: color.soft }}>
              <div className="lineup-head">
                <span className="lineup-team" style={{ color: color.text }}>
                  <span className="team-dot" style={{ background: color.solid }} />
                  {team?.name ?? `Equipo ${side}`}
                </span>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => onEditLineup(set, side)}
                  aria-label={`Editar alineación de ${team?.name ?? `Equipo ${side}`} en el Set ${set.number}`}
                >
                  <Pencil size={14} /> Editar
                </button>
              </div>
              <ul className="lineup-list">
                {lineup.map((id) => (
                  <li key={id} className="lineup-player">
                    <PlayerAvatar name={nameOf(id)} size="xs" />
                    <span>{nameOf(id)}</span>
                  </li>
                ))}
                {lineup.length === 0 && <li className="muted small">Sin alineación</li>}
              </ul>
            </div>
          );
        })}
      </div>

      {set.substitutions.length > 0 && (
        <div className="set-subs">
          <span className="eyebrow">Cambios en este set</span>
          <ul>
            {set.substitutions.map((sub) => {
              const team = sub.teamSide === 'A' ? teamA : teamB;
              const c = teamColor(team?.colorIndex ?? (sub.teamSide === 'A' ? 0 : 1));
              return (
                <li key={sub.id}>
                  <span className="team-dot" style={{ background: c.solid }} />
                  <span>
                    <strong>{team?.name ?? `Equipo ${sub.teamSide}`}</strong>: sale {nameOf(sub.playerOutId)} → entra{' '}
                    {nameOf(sub.playerInId)}
                    {sub.note ? ` · ${sub.note}` : ''} <small className="muted">({formatTime(sub.at)})</small>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <footer className="set-foot">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => onSubstitute(set)}
          disabled={set.lineupA.length === 0 && set.lineupB.length === 0}
        >
          <ArrowLeftRight size={15} /> Cambio en este set
        </button>
        <span className="muted small">
          {set.substitutions.length > 0
            ? `${set.substitutions.length} cambio${set.substitutions.length === 1 ? '' : 's'} registrado${set.substitutions.length === 1 ? '' : 's'}`
            : 'Sin cambios registrados en este set'}
        </span>
      </footer>
    </article>
  );
}

/* ------------------------------- Página ------------------------------- */

export function MatchDetailPage() {
  const { id, matchId } = useParams<{ id: string; matchId: string }>();
  const session = useSession(id);
  const navigate = useNavigate();
  const { success, error: toastError } = useToast();
  const confirm = useConfirm();

  const [editOpen, setEditOpen] = useState(false);
  const [subOpen, setSubOpen] = useState(false);
  const [subSetId, setSubSetId] = useState<string | undefined>(undefined);
  const [lineupTarget, setLineupTarget] = useState<{ setId: string; side: 'A' | 'B' } | null>(null);
  const [addingSet, setAddingSet] = useState(false);

  if (session === undefined) return <LoadingBlock label="Cargando partido…" />;

  if (session === null) {
    return (
      <div className="page">
        <EmptyState icon={<Swords size={28} />} title="Sesión no encontrada" text="La sesión de este partido ya no existe.">
          <Link to="/historial" className="btn btn-primary">
            Ver historial
          </Link>
        </EmptyState>
      </div>
    );
  }

  const match = session.matches.find((m) => m.id === matchId);
  if (!match) {
    return (
      <div className="page">
        <EmptyState icon={<Swords size={28} />} title="Partido no encontrado" text="Este partido fue eliminado o el enlace no es válido.">
          <Link to={`/sesion/${session.id}/partidos`} className="btn btn-primary">
            Volver a Partidos
          </Link>
        </EmptyState>
      </div>
    );
  }

  const teamA = session.teams.find((t) => t.id === match.teamAId);
  const teamB = session.teams.find((t) => t.id === match.teamBId);
  const outcome = matchOutcome(match);
  const playedSets = getPlayedSets(match);
  const colorA = teamColor(teamA?.colorIndex ?? 0);
  const colorB = teamColor(teamB?.colorIndex ?? 1);
  const winnerName = outcome.winnerSide === 'A' ? teamA?.name ?? 'Equipo A' : teamB?.name ?? 'Equipo B';

  const lineupSet = lineupTarget ? match.sets.find((s) => s.id === lineupTarget.setId) : undefined;

  const handleAddSet = async () => {
    setAddingSet(true);
    try {
      await addSet(session.id, match.id);
      success('Se agregó un set pendiente al partido.');
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'No se pudo agregar el set.');
    } finally {
      setAddingSet(false);
    }
  };

  const openSubstitution = (set?: MatchSet) => {
    setSubSetId(set?.id);
    setSubOpen(true);
  };

  const handleDeleteMatch = async () => {
    const ok = await confirm({
      title: `¿Eliminar «${match.name}»?`,
      message: outcome.hasResult
        ? `Se eliminará el partido con su resultado ${outcome.setsA}–${outcome.setsB} y todos sus sets. Las estadísticas se recalcularán sin este partido.`
        : 'Se eliminará el partido y sus sets pendientes. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar partido',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteMatch(session.id, match.id);
      success(`Partido «${match.name}» eliminado.`);
      navigate(`/sesion/${session.id}/partidos`);
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'No se pudo eliminar el partido.');
    }
  };

  return (
    <div className="page match-detail-page">
      <Link to={`/sesion/${session.id}/partidos`} className="back-link back-link-dark">
        <ArrowLeft size={16} /> Volver a Partidos
      </Link>

      <section className="match-hero">
        <div className="match-hero-head">
          <div>
            <span className="eyebrow on-dark">Partido · {match.name}</span>
            <h1 className="match-hero-title">
              {teamA?.name ?? 'Equipo A'} <span>vs</span> {teamB?.name ?? 'Equipo B'}
            </h1>
            <p className="match-hero-meta">
              {formatDateTime(match.scheduledAt)} · {match.sets.length} set{match.sets.length === 1 ? '' : 's'} ·{' '}
              {playedSets.length} con resultado
            </p>
          </div>
          <div className="match-hero-badge">
            {!outcome.hasResult ? (
              <span className="chip chip-neutral">Sin resultado</span>
            ) : outcome.isDraw ? (
              <span className="chip chip-warning">Empate</span>
            ) : (
              <span className="chip chip-info">Gana {winnerName}</span>
            )}
          </div>
        </div>

        <div className="match-hero-board">
          <div className="board-team">
            <span className="board-team-name">
              <span className="team-dot" style={{ background: colorA.solid }} />
              {teamA?.name ?? 'Equipo A'}
            </span>
            <strong className="board-sets">{outcome.hasResult ? outcome.setsA : '–'}</strong>
            <small>sets</small>
          </div>
          <span className="board-colon">:</span>
          <div className="board-team is-right">
            <span className="board-team-name">
              {teamB?.name ?? 'Equipo B'}
              <span className="team-dot" style={{ background: colorB.solid }} />
            </span>
            <strong className="board-sets">{outcome.hasResult ? outcome.setsB : '–'}</strong>
            <small>sets</small>
          </div>
        </div>

        {match.observations && <p className="match-hero-obs">{match.observations}</p>}

        <div className="match-hero-actions">
          <button type="button" className="btn btn-lime btn-sm" onClick={() => openSubstitution()}>
            <ArrowLeftRight size={16} /> Realizar cambio
          </button>
          <button type="button" className="btn btn-ghost-light btn-sm" onClick={() => setEditOpen(true)}>
            <Pencil size={15} /> Editar datos
          </button>
          <button type="button" className="btn btn-ghost-light btn-sm" onClick={() => void handleDeleteMatch()}>
            <Trash2 size={15} /> Eliminar partido
          </button>
        </div>
      </section>

      <div className="sets-heading">
        <div>
          <h2 className="section-heading">Sets del partido</h2>
          <p className="muted small">
            Guarda el marcador de cada set. Puedes corregirlo después: cada corrección queda en Incidencias.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => void handleAddSet()}
          disabled={addingSet || match.sets.length >= 9}
        >
          <Plus size={16} /> {match.sets.length >= 9 ? 'Máximo 9 sets' : 'Agregar set'}
        </button>
      </div>

      {match.sets.length === 0 ? (
        <EmptyState
          icon={<Swords size={28} />}
          title="Este partido no tiene sets"
          text="Agrega al menos un set para poder registrar el marcador y las alineaciones."
        >
          <button type="button" className="btn btn-primary" onClick={() => void handleAddSet()} disabled={addingSet}>
            <Plus size={17} /> Agregar primer set
          </button>
        </EmptyState>
      ) : (
        <div className="sets-list">
          {match.sets.map((set) => (
            <SetCard
              key={set.id}
              session={session}
              match={match}
              set={set}
              teamA={teamA}
              teamB={teamB}
              onEditLineup={(s, side) => setLineupTarget({ setId: s.id, side })}
              onSubstitute={(s) => openSubstitution(s)}
            />
          ))}
        </div>
      )}

      <EditMatchModal open={editOpen} onClose={() => setEditOpen(false)} session={session} match={match} />

      <SubstitutionModal
        open={subOpen}
        onClose={() => setSubOpen(false)}
        session={session}
        initialMatchId={match.id}
        initialSetId={subSetId}
      />

      {lineupTarget && lineupSet && (
        <LineupModal
          key={`${lineupSet.id}:${lineupTarget.side}`}
          open
          onClose={() => setLineupTarget(null)}
          session={session}
          match={match}
          set={lineupSet}
          side={lineupTarget.side}
        />
      )}
    </div>
  );
}
