import { ArrowLeft, CalendarDays, ChevronRight, Pencil, Trash2, TriangleAlert, UserCheck, UserX } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { formatDateTime, formatLongDate } from '../domain/dates';
import { summarizeFinance } from '../domain/finance';
import { formatSoles } from '../domain/money';
import { cleanName, validatePlayerName } from '../domain/names';
import { computeStats, emptyStats, formatPct } from '../domain/stats';
import type { Player } from '../domain/types';
import { checkPlayerName, deletePlayerIfUnused, setPlayerActive, updatePlayerName } from '../services/playerService';
import { EmptyState, InlineNote, LoadingBlock, PlayerAvatar, SessionStatusBadge, Switch } from '../ui/components';
import { useConfirm, useToast } from '../ui/feedback';
import { usePlayers, useSessions } from '../ui/hooks';
import { Modal } from '../ui/Modal';

function EditNameModal({
  open,
  onClose,
  player,
}: {
  open: boolean;
  onClose: () => void;
  player: Player;
}) {
  const { success } = useToast();
  const [name, setName] = useState(player.name);
  const [error, setError] = useState<string | null>(null);
  const [similar, setSimilar] = useState<Player[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(player.name);
    setError(null);
    setSimilar(null);
    setBusy(false);
  }, [open, player.name]);

  const save = async (allowSimilar: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await updatePlayerName(player.id, name, { allowSimilar });
      success('Nombre del jugador actualizado.');
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo actualizar el nombre.');
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    setError(null);
    const clean = cleanName(name);
    const validation = validatePlayerName(clean);
    if (validation) {
      setError(validation);
      return;
    }
    if (clean === player.name) {
      onClose();
      return;
    }
    setBusy(true);
    try {
      const res = await checkPlayerName(clean, player.id);
      if (res.exact) {
        setError(`Ya existe otro jugador llamado "${res.exact.name}".`);
        setSimilar(null);
        setBusy(false);
        return;
      }
      if (res.similar.length > 0 && !similar) {
        setSimilar(res.similar);
        setBusy(false);
        return;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo verificar el nombre.');
      setBusy(false);
      return;
    }
    setBusy(false);
    await save(Boolean(similar));
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Editar nombre"
      subtitle="El nombre nuevo se usará en las próximas sesiones. Las sesiones pasadas conservan el nombre con el que se jugaron."
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void submit()} disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar nombre'}
          </button>
        </>
      }
    >
      <div className="form-stack">
        <div className="field">
          <label htmlFor="edit-player-name">Nombre y apellido</label>
          <input
            id="edit-player-name"
            className="input"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
              setSimilar(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void submit();
              }
            }}
            maxLength={48}
            autoComplete="off"
          />
        </div>
        {similar && similar.length > 0 && (
          <InlineNote tone="warning" icon={<TriangleAlert size={18} />}>
            <span>
              El nombre se parece mucho a <strong>{similar[0].name}</strong>, que ya existe. ¿Es otra persona?
            </span>
            <div className="note-action note-action-row">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSimilar(null)}>
                Corregir nombre
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void save(true)} disabled={busy}>
                Es otra persona: guardar igual
              </button>
            </div>
          </InlineNote>
        )}
        {error && (
          <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
            {error}
          </InlineNote>
        )}
      </div>
    </Modal>
  );
}

export function PlayerDetailPage() {
  const { playerId } = useParams<{ playerId: string }>();
  const players = usePlayers();
  const sessions = useSessions();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { success, error: toastError } = useToast();
  const [editOpen, setEditOpen] = useState(false);
  const [toggling, setToggling] = useState(false);

  const statsMap = useMemo(() => computeStats(sessions ?? []), [sessions]);
  const player = players?.find((p) => p.id === playerId);

  if (!players || !sessions) return <LoadingBlock />;

  if (!player) {
    return (
      <div className="page">
        <EmptyState
          icon={<UserX size={28} />}
          title="Jugador no encontrado"
          text="Este jugador no existe o fue eliminado del directorio."
        >
          <Link to="/jugadores" className="btn btn-primary">
            Ver jugadores
          </Link>
        </EmptyState>
      </div>
    );
  }

  const stats = statsMap.get(player.id) ?? emptyStats(player.id);
  const playedSessions = [...sessions]
    .filter((s) => stats.sessionsList.includes(s.id) || s.participants.some((p) => p.playerId === player.id))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const hasHistory = playedSessions.length > 0;

  const handleToggleActive = async (next: boolean) => {
    setToggling(true);
    try {
      await setPlayerActive(player.id, next);
      success(next ? `${player.name} está activo nuevamente.` : `${player.name} quedó inactivo. Su historial se conserva.`);
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'No se pudo actualizar el estado.');
    } finally {
      setToggling(false);
    }
  };

  const handleDelete = async () => {
    const ok = await confirm({
      title: `¿Eliminar a ${player.name}?`,
      message: 'Se borrará su ficha del directorio porque aún no tiene participación en sesiones. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar jugador',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deletePlayerIfUnused(player.id);
      success('Jugador eliminado del directorio.');
      navigate('/jugadores');
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'No se pudo eliminar al jugador.');
    }
  };

  return (
    <div className="page">
      <Link to="/jugadores" className="back-link back-link-dark">
        <ArrowLeft size={16} /> Volver a Jugadores
      </Link>

      <section className="player-hero">
        <div className="player-hero-main">
          <PlayerAvatar name={player.name} size="xl" colorSeed={player.id} />
          <div className="player-hero-text">
            <span className="eyebrow">Ficha del jugador</span>
            <h1>{player.name}</h1>
            <p>
              {player.active ? 'Jugador activo' : 'Jugador inactivo'} · Registrado el {formatDateTime(player.createdAt)}
            </p>
          </div>
        </div>
        <div className="player-hero-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditOpen(true)}>
            <Pencil size={15} /> Editar nombre
          </button>
          <div className="player-active-toggle">
            <span>{player.active ? 'Activo' : 'Inactivo'}</span>
            <Switch
              checked={player.active}
              onChange={(next) => void handleToggleActive(next)}
              label="Jugador activo"
              disabled={toggling}
            />
          </div>
          {!hasHistory && (
            <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => void handleDelete()}>
              <Trash2 size={15} /> Eliminar
            </button>
          )}
        </div>
      </section>

      {!hasHistory && (
        <InlineNote tone="info" icon={<UserCheck size={18} />}>
          {player.name} todavía no participa en ninguna sesión. Agrégalo desde una sesión (pestaña «Aportes») para
          empezar a registrar su historial y sus estadísticas.
        </InlineNote>
      )}

      <section className="card">
        <div className="card-head-row">
          <div>
            <span className="eyebrow">Rendimiento histórico</span>
            <h2 className="card-title">Estadísticas</h2>
            <p className="card-subtitle">
              Calculadas desde las alineaciones reales de cada set jugado, en todas las sesiones. Los partidos se definen
              por sets ganados (empate si quedan iguales).
            </p>
          </div>
        </div>

        <div className="stat-grid">
          <div className="stat-card is-primary">
            <span>Partidos jugados</span>
            <strong>{stats.matchesPlayed}</strong>
          </div>
          <div className="stat-card">
            <span>Victorias</span>
            <strong>{stats.wins}</strong>
          </div>
          <div className="stat-card">
            <span>Empates</span>
            <strong>{stats.draws}</strong>
          </div>
          <div className="stat-card">
            <span>Derrotas</span>
            <strong>{stats.losses}</strong>
          </div>
          <div className="stat-card">
            <span>% Victorias</span>
            <strong>{formatPct(stats.winPct)}</strong>
          </div>
          <div className="stat-card is-accent">
            <span>Puntos deportivos</span>
            <strong>{stats.points}</strong>
          </div>
          <div className="stat-card">
            <span>Sets ganados</span>
            <strong>{stats.setsWon}</strong>
          </div>
          <div className="stat-card">
            <span>Sets perdidos</span>
            <strong>{stats.setsLost}</strong>
          </div>
          <div className="stat-card">
            <span>% Sets ganados</span>
            <strong>{formatPct(stats.setWinPct)}</strong>
          </div>
          <div className="stat-card">
            <span>Sesiones</span>
            <strong>{stats.sessionsList.length}</strong>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head-row">
          <div>
            <span className="eyebrow">Asistencia</span>
            <h2 className="card-title">Sesiones del jugador</h2>
          </div>
        </div>

        {playedSessions.length === 0 ? (
          <div className="mini-empty">
            <span className="mini-empty-icon">
              <CalendarDays size={18} />
            </span>
            <div>
              <strong>Aún sin sesiones</strong>
              <p>Cuando participes en una sesión, aparecerá aquí con su estado de pago y el enlace a la sesión.</p>
            </div>
          </div>
        ) : (
          <ul className="player-session-list">
            {playedSessions.map((s) => {
              const fin = summarizeFinance(s);
              const pf = fin.perParticipant.find((p) => p.playerId === player.id);
              return (
                <li key={s.id}>
                  <Link to={`/sesion/${s.id}`} className="player-session-row">
                    <span className="player-session-main">
                      <strong>{formatLongDate(s.date)}</strong>
                      <small>
                        {!pf
                          ? 'Figura en alineaciones de la sesión'
                          : !pf.pays
                            ? 'Participó · no paga cancha'
                            : pf.status === 'paid'
                              ? `Pagó ${formatSoles(pf.paidCents)}`
                              : pf.status === 'partial'
                                ? `Pagó ${formatSoles(pf.paidCents)} · debe ${formatSoles(pf.pendingCents)}`
                                : pf.status === 'free'
                                  ? 'Participó · sin costo de cancha'
                                  : `Pendiente de pago: ${formatSoles(pf.pendingCents)}`}
                      </small>
                    </span>
                    <SessionStatusBadge status={s.status} />
                    <ChevronRight size={17} className="row-chevron" aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <EditNameModal open={editOpen} onClose={() => setEditOpen(false)} player={player} />
    </div>
  );
}
