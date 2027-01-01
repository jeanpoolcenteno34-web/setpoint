import { Pencil, Plus, Trash2, Users } from 'lucide-react';
import { useState } from 'react';
import { TeamEditorModal } from '../components/TeamEditorModal';
import { teamColor, teamDefaultName } from '../domain/teams';
import type { SessionTeam } from '../domain/types';
import { deleteTeam } from '../services/teamService';
import { EmptyState, PlayerAvatar } from '../ui/components';
import { useConfirm, useToast } from '../ui/feedback';
import { useSessionCtx } from './SessionLayout';

export function EquiposPage() {
  const { session } = useSessionCtx();
  const { success, error: toastError } = useToast();
  const confirm = useConfirm();

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<SessionTeam | null>(null);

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
            text="Crea un equipo y elige a sus jugadores. Puedes crear 2, 3 o los equipos que necesiten hoy."
          >
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Plus size={17} /> Crear equipo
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
                          {team.playerIds.length} jugador{team.playerIds.length === 1 ? '' : 'es'}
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
