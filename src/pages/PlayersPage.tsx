import { ChevronRight, Search, TriangleAlert, UserPlus, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { formatPct, computeStats } from '../domain/stats';
import { cleanName, validatePlayerName } from '../domain/names';
import type { Player } from '../domain/types';
import { checkPlayerName, createPlayer } from '../services/playerService';
import { EmptyState, InlineNote, LoadingBlock, PillToggle, PlayerAvatar } from '../ui/components';
import { useToast } from '../ui/feedback';
import { usePlayers, useSessions } from '../ui/hooks';
import { Modal } from '../ui/Modal';

type Filter = 'all' | 'active' | 'inactive';

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function NewPlayerModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (player: Player) => void;
}) {
  const { success } = useToast();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [exact, setExact] = useState<Player | null>(null);
  const [similar, setSimilar] = useState<Player[] | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const reset = () => {
    setName('');
    setError(null);
    setExact(null);
    setSimilar(null);
    setBusy(false);
  };

  const close = () => {
    reset();
    onClose();
  };

  const create = async (allowSimilar: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const player = await createPlayer(name, { allowSimilar });
      success(`${player.name} se registró como jugador.`);
      reset();
      onCreated(player);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo registrar al jugador.');
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    setError(null);
    setExact(null);
    const clean = cleanName(name);
    const validation = validatePlayerName(clean);
    if (validation) {
      setError(validation);
      return;
    }
    setBusy(true);
    try {
      const res = await checkPlayerName(clean);
      if (res.exact) {
        setExact(res.exact);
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
    await create(Boolean(similar));
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Nuevo jugador"
      subtitle="Los jugadores se guardan en tu lista general y luego los agregas a cada sesión."
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={close} disabled={busy}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void submit()}
            disabled={busy || cleanName(name).length < 2}
          >
            {busy ? 'Verificando…' : 'Registrar jugador'}
          </button>
        </>
      }
    >
      <div className="form-stack">
        <div className="field">
          <label htmlFor="new-player-name">Nombre y apellido</label>
          <input
            id="new-player-name"
            className="input"
            placeholder="Ej.: Juan Pérez"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
              setExact(null);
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
            autoFocus
          />
          <p className="field-hint">
            Se bloquean nombres repetidos (aunque cambien mayúsculas, tildes o espacios) y se avisa si el nombre se parece
            mucho a otro ya registrado.
          </p>
        </div>

        {exact && (
          <InlineNote tone="warning" icon={<TriangleAlert size={18} />}>
            <strong>{exact.name}</strong> ya está registrado con ese nombre. No se puede crear un duplicado.
            <div className="note-action">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  reset();
                  onClose();
                  navigate(`/jugadores/${exact.id}`);
                }}
              >
                Ver su perfil
              </button>
            </div>
          </InlineNote>
        )}

        {similar && similar.length > 0 && (
          <InlineNote tone="warning" icon={<TriangleAlert size={18} />}>
            <span>
              El nombre se parece mucho a <strong>{similar[0].name}</strong>, que ya existe. Si es la misma persona, no
              crees otra ficha; si es alguien distinto, confírmalo.
            </span>
            <div className="note-action note-action-row">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  const target = similar[0];
                  reset();
                  onClose();
                  navigate(`/jugadores/${target.id}`);
                }}
              >
                Ver a {similar[0].name}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void create(true)}
                disabled={busy}
              >
                Es otra persona: registrar igual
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

export function PlayersPage() {
  const players = usePlayers();
  const sessions = useSessions();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [newOpen, setNewOpen] = useState(false);

  const stats = useMemo(() => computeStats(sessions ?? []), [sessions]);

  if (!players || !sessions) return <LoadingBlock />;

  const activeCount = players.filter((p) => p.active).length;
  const inactiveCount = players.length - activeCount;
  const q = normalize(search.trim());

  const visible = players.filter((p) => {
    if (filter === 'active' && !p.active) return false;
    if (filter === 'inactive' && p.active) return false;
    if (q && !normalize(p.name).includes(q)) return false;
    return true;
  });

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <span className="eyebrow">Directorio</span>
          <h1 className="page-title">Jugadores</h1>
          <p className="page-subtitle">
            {players.length} jugador{players.length === 1 ? '' : 'es'} registrado{players.length === 1 ? '' : 's'} ·{' '}
            {activeCount} activo{activeCount === 1 ? '' : 's'}
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setNewOpen(true)}>
          <UserPlus size={17} /> Nuevo jugador
        </button>
      </header>

      {players.length === 0 ? (
        <EmptyState
          icon={<Users size={28} />}
          title="Aún no hay jugadores registrados"
          text="Registra aquí a tus jugadores o créalos directamente al agregar participantes en una sesión. Los nombres no se duplican."
        >
          <button type="button" className="btn btn-primary" onClick={() => setNewOpen(true)}>
            <UserPlus size={17} /> Registrar primer jugador
          </button>
        </EmptyState>
      ) : (
        <section className="card">
          <div className="list-controls">
            <PillToggle<Filter>
              ariaLabel="Filtrar jugadores"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: 'Todos', count: players.length },
                { value: 'active', label: 'Activos', count: activeCount },
                { value: 'inactive', label: 'Inactivos', count: inactiveCount },
              ]}
            />
            <div className="search-box search-box-sm">
              <Search size={16} aria-hidden="true" />
              <input
                className="input"
                placeholder="Buscar jugador…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Buscar jugador"
              />
            </div>
          </div>

          {visible.length === 0 ? (
            <div className="mini-empty">
              <span className="mini-empty-icon">
                <Search size={18} />
              </span>
              <div>
                <strong>Sin resultados</strong>
                <p>Ningún jugador coincide con el filtro o la búsqueda.</p>
              </div>
            </div>
          ) : (
            <ul className="player-list">
              {visible.map((p) => {
                const st = stats.get(p.id);
                return (
                  <li key={p.id}>
                    <Link to={`/jugadores/${p.id}`} className={`player-row${p.active ? '' : ' is-inactive'}`}>
                      <PlayerAvatar name={p.name} size="md" />
                      <span className="participant-main">
                        <span className="participant-name">
                          {p.name}
                          {!p.active && <span className="chip chip-neutral">Inactivo</span>}
                        </span>
                        <span className="participant-sub">
                          {st && st.matchesPlayed > 0
                            ? `${st.matchesPlayed} partido${st.matchesPlayed === 1 ? '' : 's'} · ${st.wins}G ${st.draws}E ${st.losses}P · ${formatPct(st.winPct)} victorias · ${st.points} pts`
                            : st && st.sessionsList.length > 0
                              ? `${st.sessionsList.length} sesión${st.sessionsList.length === 1 ? '' : 'es'} · sin partidos con resultado`
                              : 'Sin actividad registrada todavía'}
                        </span>
                      </span>
                      {st && st.setsPlayed > 0 && (
                        <span className="player-row-stat">
                          <strong>{st.setsWon}</strong>
                          <small>sets ganados</small>
                        </span>
                      )}
                      <ChevronRight size={17} className="row-chevron" aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      <NewPlayerModal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onCreated={(player) => {
          setNewOpen(false);
          navigate(`/jugadores/${player.id}`);
        }}
      />
    </div>
  );
}
