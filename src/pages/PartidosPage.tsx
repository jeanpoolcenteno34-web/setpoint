import { ArrowLeftRight, HandCoins, Plus, Swords, Users } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MatchSummaryRow } from '../components/MatchSummaryRow';
import { NewMatchModal } from '../components/NewMatchModal';
import { SubstitutionModal } from '../components/SubstitutionModal';
import { computeBetTotals } from '../domain/bets';
import { formatSoles } from '../domain/money';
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
  const betTotals = computeBetTotals(session);
  const nameOf = (id: string) => session.participants.find((p) => p.playerId === id)?.name ?? 'Jugador';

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
              text="Crea el primer partido entre dos equipos y marca quién gana el set tocando el nombre del equipo."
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

      {betTotals.length > 0 && (
        <section className="card bets-summary-card">
          <div className="card-head-row">
            <div>
              <span className="eyebrow">
                <HandCoins size={13} /> Apuestas de la sesión
              </span>
              <h2 className="card-title">Quién ganó y quién perdió</h2>
              <p className="card-subtitle">
                Ordenado de mayor a menor ganancia. Es un registro entre jugadores: no pasa por Caja.
              </p>
            </div>
            <span className="chip chip-info">{betTotals.length} jugadores apostaron</span>
          </div>
          <div className="bets-scroll">
            <table className="report-table bets-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Jugador</th>
                  <th className="num">Ganó</th>
                  <th className="num">Perdió</th>
                  <th className="num">Neto</th>
                </tr>
              </thead>
              <tbody>
                {betTotals.map((t, i) => (
                  <tr key={t.playerId}>
                    <td>{i + 1}</td>
                    <td>{nameOf(t.playerId)}</td>
                    <td className="num money-good">{t.wonCents > 0 ? `+${formatSoles(t.wonCents)}` : '—'}</td>
                    <td className="num money-bad">{t.lostCents > 0 ? `−${formatSoles(t.lostCents)}` : '—'}</td>
                    <td className={`num ${t.netCents > 0 ? 'money-good' : t.netCents < 0 ? 'money-bad' : 'money-neutral'}`}>
                      <strong>
                        {t.netCents > 0 ? `+${formatSoles(t.netCents)}` : t.netCents < 0 ? `−${formatSoles(-t.netCents)}` : formatSoles(0)}
                      </strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="info-grid">
        <div className="info-card">
          <strong>Resultados por set</strong>
          <p>
            Cada set se guarda por separado. Si un jugador solo entra en un set, cuenta únicamente el
            resultado de ese set.
          </p>
        </div>
        <div className="info-card">
          <strong>Alineaciones por set</strong>
          <p>
            Los sets se crean con la plantilla del equipo, pero puedes ajustar quién juega cada set antes de marcar el
            ganador.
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
