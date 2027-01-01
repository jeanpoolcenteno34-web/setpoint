import { Check, Search, TriangleAlert, UserPlus, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { cleanName, findSimilarPlayers } from '../domain/names';
import type { Player, Session } from '../domain/types';
import { addExistingParticipants, addNewPlayerToSession } from '../services/participantService';
import { InlineNote, PlayerAvatar } from '../ui/components';
import { useToast } from '../ui/feedback';
import { usePlayers } from '../ui/hooks';
import { Modal } from '../ui/Modal';

type Tab = 'existing' | 'new';

export function AddParticipantsModal({
  open,
  onClose,
  session,
}: {
  open: boolean;
  onClose: () => void;
  session: Session;
}) {
  const { success } = useToast();
  const players = usePlayers();

  const [tab, setTab] = useState<Tab>('existing');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [newName, setNewName] = useState('');
  const [newError, setNewError] = useState<string | null>(null);
  const [newBusy, setNewBusy] = useState(false);
  const [similar, setSimilar] = useState<Player[] | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab('existing');
    setSearch('');
    setSelected(new Set());
    setError(null);
    setBusy(false);
    setNewName('');
    setNewError(null);
    setNewBusy(false);
    setSimilar(null);
  }, [open]);

  const inSession = useMemo(() => new Set(session.participants.map((p) => p.playerId)), [session.participants]);

  const available = useMemo(() => {
    if (!players) return [];
    const q = cleanName(search).toLowerCase();
    const norm = (s: string) =>
      s
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    return players.filter((p) => !inSession.has(p.id) && (q === '' || norm(p.name).includes(norm(q))));
  }, [players, inSession, search]);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setError(null);
  };

  const toggleAll = () => {
    if (available.length > 0 && available.every((p) => selected.has(p.id))) {
      setSelected(new Set());
    } else {
      setSelected(new Set(available.map((p) => p.id)));
    }
    setError(null);
  };

  const submitExisting = async () => {
    const ids = Array.from(selected).filter((id) => !inSession.has(id));
    if (ids.length === 0) {
      setError('Selecciona al menos un jugador de la lista.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const count = ids.length;
      await addExistingParticipants(session.id, ids);
      success(count === 1 ? 'Se agregó 1 participante a la sesión.' : `Se agregaron ${count} participantes a la sesión.`);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron agregar los participantes.');
    } finally {
      setBusy(false);
    }
  };

  const attachExisting = async (player: Player) => {
    setNewBusy(true);
    setNewError(null);
    try {
      if (inSession.has(player.id)) {
        setNewError(`${player.name} ya está en la lista de participantes de esta sesión.`);
        setNewBusy(false);
        return;
      }
      await addExistingParticipants(session.id, [player.id]);
      success(`${player.name} se agregó a la sesión.`);
      onClose();
    } catch (e) {
      setNewError(e instanceof Error ? e.message : 'No se pudo agregar a la persona.');
      setNewBusy(false);
    }
  };

  const createNew = async (allowSimilar: boolean) => {
    setNewBusy(true);
    setNewError(null);
    try {
      const { player } = await addNewPlayerToSession(session.id, newName, { allowSimilar });
      success(`${player.name} se registró y se agregó a la sesión.`);
      onClose();
    } catch (e) {
      setNewError(e instanceof Error ? e.message : 'No se pudo registrar a la persona.');
      setNewBusy(false);
    }
  };

  const handleNewSubmit = async () => {
    setNewError(null);
    const clean = cleanName(newName);
    if (clean.length < 2) {
      setNewError('Escribe el nombre de la persona (mínimo 2 caracteres).');
      return;
    }
    if (!players) {
      setNewError('Cargando jugadores registrados, intenta de nuevo en un momento.');
      return;
    }
    const res = findSimilarPlayers(clean, players);
    if (res.exact) {
      await attachExisting(res.exact);
      return;
    }
    if (res.similar.length > 0 && !similar) {
      setSimilar(res.similar);
      return;
    }
    await createNew(Boolean(similar));
  };

  const allSelected = available.length > 0 && available.every((p) => selected.has(p.id));
  const exactMatch = useMemo(() => {
    const clean = cleanName(newName);
    if (!players || clean.length < 2) return null;
    return findSimilarPlayers(clean, players).exact;
  }, [newName, players]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Agregar participantes"
      subtitle="Los participantes son las personas que juegan esta sesión. Su nombre queda guardado como copia histórica."
      size="md"
      footer={
        tab === 'existing' ? (
          <>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={submitExisting}
              disabled={busy || selected.size === 0}
            >
              <UserPlus size={17} /> {busy ? 'Agregando…' : `Agregar${selected.size > 0 ? ` (${selected.size})` : ''}`}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={newBusy}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleNewSubmit}
              disabled={newBusy || cleanName(newName).length < 2}
            >
              <UserPlus size={17} /> {newBusy ? 'Agregando…' : 'Registrar y agregar'}
            </button>
          </>
        )
      }
    >
      <div className="segmented" role="tablist" aria-label="Origen del participante">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'existing'}
          className={`segmented-btn${tab === 'existing' ? ' is-active' : ''}`}
          onClick={() => setTab('existing')}
        >
          <Users size={16} /> Jugadores registrados
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'new'}
          className={`segmented-btn${tab === 'new' ? ' is-active' : ''}`}
          onClick={() => setTab('new')}
        >
          <UserPlus size={16} /> Persona nueva
        </button>
      </div>

      {tab === 'existing' ? (
        <div className="form-stack">
          <div className="search-box">
            <Search size={17} aria-hidden="true" />
            <input
              className="input"
              placeholder="Buscar por nombre…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Buscar jugador"
            />
          </div>

          {!players ? (
            <p className="muted small">Cargando jugadores…</p>
          ) : available.length === 0 ? (
            <InlineNote tone="info" icon={<Users size={18} />}>
              {players.length === 0
                ? 'Aún no hay jugadores registrados. Usa la pestaña «Persona nueva» para crear el primero.'
                : search.trim()
                  ? 'Ningún jugador registrado coincide con la búsqueda o ya están todos en la sesión.'
                  : 'Todos los jugadores registrados ya están en esta sesión. Puedes crear una persona nueva.'}
            </InlineNote>
          ) : (
            <>
              <div className="list-toolbar">
                <span className="muted small">
                  {available.length} jugador{available.length === 1 ? '' : 'es'} disponible
                  {available.length === 1 ? '' : 's'}
                </span>
                <button type="button" className="link-btn" onClick={toggleAll}>
                  {allSelected ? 'Quitar selección' : 'Seleccionar todos'}
                </button>
              </div>
              <ul className="pick-list">
                {available.map((p) => {
                  const isSel = selected.has(p.id);
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        className={`pick-item${isSel ? ' is-selected' : ''}`}
                        onClick={() => toggle(p.id)}
                        aria-pressed={isSel}
                      >
                        <span className={`pick-check${isSel ? ' is-on' : ''}`} aria-hidden="true">
                          {isSel && <Check size={14} />}
                        </span>
                        <PlayerAvatar name={p.name} size="sm" />
                        <span className="pick-name">
                          {p.name}
                          {!p.active && <span className="chip chip-neutral">Inactivo</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {error && (
            <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
              {error}
            </InlineNote>
          )}
        </div>
      ) : (
        <div className="form-stack">
          <div className="field">
            <label htmlFor="add-new-name">Nombre y apellido</label>
            <input
              id="add-new-name"
              className="input"
              placeholder="Ej.: Ana Torres"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                setNewError(null);
                setSimilar(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleNewSubmit();
                }
              }}
              maxLength={48}
              autoComplete="off"
            />
            <p className="field-hint">
              Se registra en la lista general de jugadores y se agrega a esta sesión. Se evitan duplicados por nombre y
              por errores de escritura.
            </p>
          </div>

          {exactMatch && (
            <InlineNote tone="info" icon={<Users size={18} />}>
              <strong>{exactMatch.name}</strong> ya está registrado como jugador.
              <div className="note-action note-action-row">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => attachExisting(exactMatch)}
                  disabled={newBusy}
                >
                  {inSession.has(exactMatch.id) ? 'Ya está en la sesión' : 'Es la misma persona: agregar a la sesión'}
                </button>
              </div>
            </InlineNote>
          )}

          {similar && similar.length > 0 && (
            <InlineNote tone="warning" icon={<TriangleAlert size={18} />}>
              <span>
                El nombre se parece a <strong>{similar[0].name}</strong>, que ya está registrado. ¿Es la misma persona?
              </span>
              <div className="note-action note-action-row">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => attachExisting(similar[0])}
                  disabled={newBusy}
                >
                  Es la misma persona
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => createNew(true)}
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

          <p className="muted small">
            Al agregarla, la persona queda como responsable del alquiler y su aporte se calcula al instante según el costo
            de cancha y el número de responsables.
          </p>
        </div>
      )}
    </Modal>
  );
}
