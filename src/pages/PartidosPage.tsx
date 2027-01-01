import { ArrowLeftRight, Plus, Swords, Users } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MatchSummaryRow } from '../components/MatchSummaryRow';
import { NewMatchModal } from '../components/NewMatchModal';
import { SubstitutionModal } from '../components/SubstitutionModal';
import { getPlayedSets } from '../domain/stats';
import { EmptyState } from '../ui/components';
import { useSessionCtx } from './SessionLayout';

export function PartidosPage() {
  const { session } = useSessionCtx();
  const [newOpen, setNewOpen] = useState(false);
  const [subOpen, setSubOpen] = useState(false);

  const matches = session.matches;
  const withResult = matches.filter((m) => getPlayedSets(m).length > 0).length;
  const totalSets = matches.reduce((acc, m) => acc + m.sets.length, 0);
  const playedSets = matches.reduce((acc, m) => acc + getPlayedSets(m).length, 0);

  return (
    <div className="session-tab-panel">
      <section className="card">
        <div className="card-head-row">
          <div>
            <span className="eyebrow">Jornada deportiva</span>
            <h2 className="card-title">Partidos</h2>
            <p className="card-subtitle">
              {matches.length} partido{matches.length === 1 ? '' : 's'} · {withResult} con resultado · {playedSets} de{' '}
              {totalSets} sets registrados
            </p>
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setSubOpen(true)}
              disabled={matches.length === 0}
            >
              <ArrowLeftRight size={16} /> Realizar cambio
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setNewOpen(true)}>
              <Plus size={16} /> Nuevo partido
            </button>
          </div>
        </div>

        {session.teams.length < 2 && (
          <div className="mini-empty">
            <span className="mini-empty-icon">
              <Users size={18} />
            </span>
            <div>
              <strong>Primero arma al menos dos equipos</strong>
              <p>
                Los partidos enfrentan a dos equipos de la sesión.{' '}
                <Link to={`/sesion/${session.id}/equipos`} className="text-link">
                  Ir a Equipos
                </Link>
              </p>
            </div>
          </div>
        )}

        {matches.length === 0 ? (
          session.teams.length >= 2 && (
            <EmptyState
              icon={<Swords size={28} />}
              title="Aún no hay partidos"
              text="Crea el primer partido entre dos equipos. Se crearán los sets pendientes con sus alineaciones y podrás registrar el marcador de cada set."
            >
              <button type="button" className="btn btn-primary" onClick={() => setNewOpen(true)}>
                <Plus size={17} /> Crear partido
              </button>
            </EmptyState>
          )
        ) : (
          <div className="match-list">
            {matches.map((m) => (
              <MatchSummaryRow key={m.id} session={session} match={m} />
            ))}
          </div>
        )}
      </section>

      <div className="info-grid">
        <div className="info-card">
          <strong>Resultados por set</strong>
          <p>
            Cada set se guarda por separado. Si un jugador solo entra en un set, para las estadísticas cuenta únicamente el
            resultado de ese set.
          </p>
        </div>
        <div className="info-card">
          <strong>Alineaciones por set</strong>
          <p>
            Los sets se crean con la plantilla del equipo, pero puedes ajustar quién juega cada set antes de guardar su
            marcador.
          </p>
        </div>
        <div className="info-card">
          <strong>Cambios con impacto en alquiler</strong>
          <p>
            Si un cambio hace salir a alguien que paga y entrar a alguien que no paga (o al revés), se registra una
            incidencia para que revises los responsables.
          </p>
        </div>
      </div>

      <NewMatchModal open={newOpen} onClose={() => setNewOpen(false)} session={session} />
      <SubstitutionModal open={subOpen} onClose={() => setSubOpen(false)} session={session} />
    </div>
  );
}
