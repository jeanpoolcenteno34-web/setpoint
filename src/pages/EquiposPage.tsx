import {
  Check,
  Pencil,
  Plus,
  RefreshCw,
  Shuffle,
  Sparkles,
  Trash2,
  TriangleAlert,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { TeamEditorModal } from '../components/TeamEditorModal';
import type { GeneratedTeamDraft } from '../domain/teams';
import { generateTeams, teamColor, teamDefaultName, TEAM_COLORS } from '../domain/teams';
import type { SessionTeam } from '../domain/types';
import { deleteTeam, saveGeneratedTeams } from '../services/teamService';
import { EmptyState, InlineNote, PlayerAvatar, Stepper } from '../ui/components';
import { useConfirm, useToast } from '../ui/feedback';
import { useSessionCtx } from './SessionLayout';

const MAX_TEAMS = 6;

const SOURCE_LABEL: Record<SessionTeam['source'], string> = {
  manual: 'Manual',
  random: 'Aleatorio',
  balanced: 'Equilibrado',
};

export function EquiposPage() {
  const { session } = useSessionCtx();
  const { success, error: toastError } = useToast();
  const confirm = useConfirm();

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<SessionTeam | null>(null);
  const [teamCount, setTeamCount] = useState(2);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [preview, setPreview] = useState<{ drafts: GeneratedTeamDraft[] } | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // Si cambia la sesión, limpia la propuesta pendiente.
    setPreview(null);
    setSelected(null);
    setGenError(null);
  }, [session.id]);

  const eligibleIds = useMemo(() => session.participants.map((p) => p.playerId), [session.participants]);
  const defaultSelected = useMemo(() => {
    const active = session.participants.filter((p) => !p.leftAt).map((p) => p.playerId);
    return new Set(active.length > 0 ? active : eligibleIds);
  }, [session.participants, eligibleIds]);

  const effectiveSelected = useMemo(() => {
    if (!selected) return defaultSelected;
    const allowed = new Set(eligibleIds);
    return new Set(Array.from(selected).filter((id) => allowed.has(id)));
  }, [selected, defaultSelected, eligibleIds]);

  const selectedCount = effectiveSelected.size;
  const maxTeams = Math.max(2, Math.min(MAX_TEAMS, selectedCount || 2));
  const effectiveCount = Math.min(teamCount, maxTeams);

  const toggleSelected = (id: string) => {
    const next = new Set(effectiveSelected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
    setPreview(null);
    setGenError(null);
  };

  const selectAll = () => {
    setSelected(new Set(eligibleIds));
    setPreview(null);
  };

  const generate = () => {
    setGenError(null);
    const ids = eligibleIds.filter((id) => effectiveSelected.has(id));
    if (ids.length < 2) {
      setGenError('Selecciona al menos 2 participantes para generar equipos.');
      return;
    }
    const drafts = generateTeams(ids, effectiveCount, Math.random);
    const empty = drafts.find((d) => d.playerIds.length === 0);
    if (empty) {
      setGenError('Hay más equipos que participantes seleccionados. Reduce la cantidad de equipos.');
      return;
    }
    setPreview({ drafts });
  };

  const savePreview = async () => {
    if (!preview) return;
    setSaving(true);
    setGenError(null);
    try {
      const saved = await saveGeneratedTeams(session.id, preview.drafts);
      success(`Se guardaron ${saved.length} equipos aleatorios.`);
      setPreview(null);
      setSelected(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'No se pudieron guardar los equipos.';
      setGenError(msg);
      toastError(msg);
    } finally {
      setSaving(false);
    }
  };

  const openCreate = () => {
    setEditingTeam(null);
    setEditorOpen(true);
  };

  const openEdit = (team: SessionTeam) => {
    setEditingTeam(team);
    setEditorOpen(true);
  };

  const handleDelete = async (team: SessionTeam) => {
    const ok = await confirm({
      title: `¿Eliminar «${team.name}»?`,
      message: 'Se quitará el equipo de esta sesión. Si participa en algún partido, primero deberás eliminarlo o ajustarlo.',
      confirmLabel: 'Eliminar equipo',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteTeam(session.id, team.id);
      success(`Equipo «${team.name}» eliminado.`);
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'No se pudo eliminar el equipo.');
    }
  };

  const nameOf = (id: string) => session.participants.find((p) => p.playerId === id)?.name ?? 'Jugador';

  const participantInTeams = (playerId: string) => session.teams.find((t) => t.playerIds.includes(playerId));

  return (
    <div className="session-tab-panel">
      <section className="card">
        <div className="card-head-row">
          <div>
            <span className="eyebrow">Plantillas</span>
            <h2 className="card-title">Equipos de la sesión</h2>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
            <Plus size={16} /> Nuevo equipo
          </button>
        </div>

        {session.teams.length === 0 ? (
          <EmptyState
            icon={<Users size={28} />}
            title="Aún no hay equipos"
            text="Crea un equipo manualmente o usa el generador para repartir a los participantes de forma aleatoria."
          >
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Plus size={17} /> Crear equipo manual
            </button>
          </EmptyState>
        ) : (
          <div className="team-grid">
            {session.teams.map((team) => {
              const color = teamColor(team.colorIndex);
              const matchesCount = session.matches.filter((m) => m.teamAId === team.id || m.teamBId === team.id).length;
              return (
                <article key={team.id} className="team-card" style={{ ['--team-color' as string]: color.solid, ['--team-soft' as string]: color.soft }}>
                  <div className="team-card-head">
                    <div className="team-card-title">
                      <span className="team-card-dot" style={{ background: color.solid }} />
                      <div>
                        <h3>{team.name}</h3>
                        <span className="team-card-meta">
                          {team.playerIds.length} jugador{team.playerIds.length === 1 ? '' : 'es'} · {SOURCE_LABEL[team.source]}
                          {matchesCount > 0 ? ` · ${matchesCount} partido${matchesCount === 1 ? '' : 's'}` : ''}
                        </span>
                      </div>
                    </div>
                    <div className="team-card-actions">
                      <button type="button" className="icon-btn" onClick={() => openEdit(team)} aria-label={`Editar ${team.name}`}>
                        <Pencil size={17} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn-danger"
                        onClick={() => void handleDelete(team)}
                        aria-label={`Eliminar ${team.name}`}
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </div>
                  <div className="team-roster">
                    {team.playerIds.map((id) => {
                      const p = session.participants.find((x) => x.playerId === id);
                      return (
                        <span key={id} className="roster-chip">
                          <PlayerAvatar name={p?.name ?? 'Jugador'} size="xs" />
                          {p?.name ?? 'Jugador'}
                        </span>
                      );
                    })}
                    {team.playerIds.length === 0 && <span className="muted small">Sin jugadores</span>}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="card generator-card">
        <div className="card-head-row">
          <div>
            <span className="eyebrow">Reparto automático</span>
            <h2 className="card-title">Generar equipos</h2>
          </div>
        </div>

        {session.participants.length < 2 ? (
          <InlineNote tone="info" icon={<TriangleAlert size={18} />}>
            Necesitas al menos 2 participantes en la sesión para generar equipos. Agrégalos en la pestaña «Aportes».
          </InlineNote>
        ) : (
          <>
            <div className="generator-controls">
              <div className="field">
                <span className="field-label">Reparto aleatorio</span>
                <div className="mode-cards" role="group" aria-label="Método de generación">
                  <div className="mode-card is-active" aria-pressed="true">
                    <span className="mode-icon">
                      <Shuffle size={20} />
                    </span>
                    <span>
                      <strong>Aleatorio</strong>
                      <small>Mezcla a los participantes y los reparte en serpentina con diferencia máxima de 1 jugador.</small>
                    </span>
                  </div>
                </div>
                <p className="field-hint">
                  El generador solo hace grupos al azar: después puedes ajustar las plantillas manualmente.
                </p>
              </div>

              <div className="generator-count">
                <span className="field-label">Cantidad de equipos</span>
                <Stepper
                  value={effectiveCount}
                  onChange={(v) => {
                    setTeamCount(v);
                    setPreview(null);
                  }}
                  min={2}
                  max={maxTeams}
                  ariaLabel="Cantidad de equipos a generar"
                />
                <span className="muted small">
                  {selectedCount} participante{selectedCount === 1 ? '' : 's'} seleccionado{selectedCount === 1 ? '' : 's'}
                </span>
              </div>
            </div>

            <div className="field">
              <div className="list-toolbar">
                <span className="field-label">Participantes a repartir</span>
                <div className="btn-row">
                  <button type="button" className="link-btn" onClick={selectAll}>
                    Todos
                  </button>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => {
                      setSelected(new Set());
                      setPreview(null);
                    }}
                  >
                    Ninguno
                  </button>
                </div>
              </div>
              <ul className="pick-grid pick-grid-3">
                {session.participants.map((p) => {
                  const isSel = effectiveSelected.has(p.playerId);
                  const other = participantInTeams(p.playerId);
                  return (
                    <li key={p.playerId}>
                      <button
                        type="button"
                        className={`pick-item${isSel ? ' is-selected' : ''}`}
                        onClick={() => toggleSelected(p.playerId)}
                        aria-pressed={isSel}
                      >
                        <span className={`pick-check${isSel ? ' is-on' : ''}`} aria-hidden="true">
                          {isSel && <Check size={14} />}
                        </span>
                        <PlayerAvatar name={p.name} size="xs" />
                        <span className="pick-name">
                          {p.name}
                          {p.leftAt && <small> · retirado</small>}
                          {other && <small> · en {other.name}</small>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            {genError && (
              <InlineNote tone="danger" icon={<TriangleAlert size={18} />}>
                {genError}
              </InlineNote>
            )}

            {!preview ? (
              <div className="generator-actions">
                <button type="button" className="btn btn-primary" onClick={generate} disabled={selectedCount < 2}>
                  <Sparkles size={17} /> Generar propuesta
                </button>
                <p className="field-hint">
                  La propuesta no se guarda hasta que la confirmes. Los equipos actuales que no se usan en partidos se
                  reemplazan; los que ya juegan partidos se conservan.
                </p>
              </div>
            ) : (
              <div className="preview-block">
                <div className="preview-head">
                  <div>
                    <span className="eyebrow">Propuesta sin guardar</span>
                    <h3 className="preview-title">
                      {preview.drafts.length} equipos · reparto aleatorio
                    </h3>
                  </div>
                </div>

                <div className="team-grid">
                  {preview.drafts.map((d, i) => {
                    const color = teamColor(d.colorIndex % TEAM_COLORS.length);
                    return (
                      <article
                        key={`${d.name}-${i}`}
                        className="team-card is-preview"
                        style={{ ['--team-color' as string]: color.solid, ['--team-soft' as string]: color.soft }}
                      >
                        <div className="team-card-head">
                          <div className="team-card-title">
                            <span className="team-card-dot" style={{ background: color.solid }} />
                            <div>
                              <h3>{d.name}</h3>
                              <span className="team-card-meta">
                                {d.playerIds.length} jugador{d.playerIds.length === 1 ? '' : 'es'} · aleatorio
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="team-roster is-column">
                          {d.playerIds.map((id) => (
                            <div key={id} className="preview-player">
                              <PlayerAvatar name={nameOf(id)} size="xs" />
                              <span>{nameOf(id)}</span>
                            </div>
                          ))}
                        </div>
                      </article>
                    );
                  })}
                </div>

                <div className="preview-actions">
                  <button type="button" className="btn btn-secondary" onClick={generate} disabled={saving}>
                    <RefreshCw size={16} /> Volver a generar
                  </button>
                  <button type="button" className="btn btn-primary" onClick={() => void savePreview()} disabled={saving}>
                    {saving ? 'Guardando…' : 'Guardar estos equipos'}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <TeamEditorModal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        session={session}
        team={editingTeam}
        defaultName={teamDefaultName(session.teams.length)}
      />
    </div>
  );
}
