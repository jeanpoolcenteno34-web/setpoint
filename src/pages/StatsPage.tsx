import { Award, CalendarDays, ChartNoAxesColumn, Crown, Medal, Swords, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  dateInPeriod,
  isCurrentPeriod,
  periodInfo,
  shiftPeriod,
  todayStr,
  type PeriodKind,
} from '../domain/dates';
import {
  buildRanking,
  formatPct,
  getPlayedSets,
  matchOutcome,
  rankingValue,
  type RankingMetric,
} from '../domain/stats';
import { DateNav, EmptyState, InlineNote, LoadingBlock, PillToggle, PlayerAvatar } from '../ui/components';
import { usePlayers, useSessions } from '../ui/hooks';

const PERIOD_OPTIONS: { value: PeriodKind; label: string }[] = [
  { value: 'day', label: 'Día' },
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mes' },
  { value: 'year', label: 'Año' },
  { value: 'all', label: 'Todo' },
];

const METRIC_OPTIONS: { value: RankingMetric; label: string }[] = [
  { value: 'wins', label: 'Victorias' },
  { value: 'points', label: 'Puntos' },
  { value: 'winPct', label: '% Victorias' },
  { value: 'setsWon', label: 'Sets ganados' },
  { value: 'participations', label: 'Participaciones' },
];

const METRIC_HINT: Record<RankingMetric, string> = {
  wins: 'Solo aparecen jugadores con al menos un partido jugado. Se ordena por victorias y se desempata por partidos jugados y % de sets.',
  points: 'Solo aparecen jugadores con al menos un partido jugado. Se suman los puntos deportivos de cada sesión.',
  winPct: 'Solo aparecen jugadores con al menos un partido jugado. Se ordena por porcentaje de victorias.',
  setsWon: 'Solo aparecen jugadores con al menos un set jugado. Cada set cuenta según la alineación real en ese set.',
  participations: 'Solo aparecen jugadores con al menos una sesión (como participante o en alineaciones).',
};

export function StatsPage() {
  const sessions = useSessions();
  const players = usePlayers();
  const [period, setPeriod] = useState<PeriodKind>('week');
  const [anchor, setAnchor] = useState(todayStr());
  const [metric, setMetric] = useState<RankingMetric>('wins');

  const info = useMemo(() => periodInfo(period, anchor), [period, anchor]);

  const filtered = useMemo(
    () => (sessions ?? []).filter((s) => dateInPeriod(s.date, period, anchor)),
    [sessions, period, anchor]
  );

  const ranking = useMemo(() => buildRanking(filtered, players ?? [], metric), [filtered, players, metric]);

  const totals = useMemo(() => {
    let matches = 0;
    let playedMatches = 0;
    let setsPlayed = 0;
    for (const s of filtered) {
      matches += s.matches.length;
      playedMatches += s.matches.filter((m) => matchOutcome(m).hasResult).length;
      setsPlayed += s.matches.reduce((acc, m) => acc + getPlayedSets(m).length, 0);
    }
    return { matches, playedMatches, setsPlayed };
  }, [filtered]);

  if (!sessions || !players) return <LoadingBlock />;

  const isAll = period === 'all';
  const podium = ranking.slice(0, 3);
  const showToday = !isAll && !isCurrentPeriod(period, anchor);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <span className="eyebrow">Rendimiento</span>
          <h1 className="page-title">Estadísticas</h1>
          <p className="page-subtitle">
            Rankings calculados con las alineaciones reales de cada set. Elige un periodo y una métrica.
          </p>
        </div>
      </header>

      <section className="card stats-filter-card">
        <div className="stats-filter-row">
          <PillToggle<PeriodKind>
            ariaLabel="Periodo de las estadísticas"
            value={period}
            onChange={(next) => {
              setPeriod(next);
              setAnchor(todayStr());
            }}
            options={PERIOD_OPTIONS}
          />
          <div className="stats-nav-wrap">
            {isAll ? (
              <span className="stats-all-label">
                <CalendarDays size={16} /> Todas las sesiones registradas
              </span>
            ) : (
              <DateNav
                label={info.label}
                onPrev={() => setAnchor((a) => shiftPeriod(period, a, -1))}
                onNext={() => setAnchor((a) => shiftPeriod(period, a, 1))}
                onToday={() => setAnchor(todayStr())}
                showToday={showToday}
              />
            )}
          </div>
        </div>

        <div className="tile-grid tile-grid-4 stats-totals">
          <div className="stat-tile">
            <span className="stat-label">Sesiones</span>
            <strong className="stat-value">{filtered.length}</strong>
          </div>
          <div className="stat-tile">
            <span className="stat-label">Partidos con resultado</span>
            <strong className="stat-value">
              {totals.playedMatches}
              <small> / {totals.matches}</small>
            </strong>
          </div>
          <div className="stat-tile">
            <span className="stat-label">Sets registrados</span>
            <strong className="stat-value">{totals.setsPlayed}</strong>
          </div>
          <div className="stat-tile">
            <span className="stat-label">Jugadores en el ranking</span>
            <strong className="stat-value">{ranking.length}</strong>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head-row">
          <div>
            <span className="eyebrow">Ranking</span>
            <h2 className="card-title">¿Quién lidera?</h2>
          </div>
        </div>

        <PillToggle<RankingMetric>
          ariaLabel="Métrica del ranking"
          value={metric}
          onChange={setMetric}
          options={METRIC_OPTIONS}
        />
        <p className="metric-hint">{METRIC_HINT[metric]}</p>

        {ranking.length === 0 ? (
          <EmptyState
            icon={<ChartNoAxesColumn size={28} />}
            title="Sin actividad en este periodo"
            text={
              filtered.length === 0
                ? 'No hay sesiones en el periodo seleccionado. Cambia de periodo o crea una sesión nueva para empezar a competir.'
                : 'Las sesiones de este periodo todavía no tienen partidos con resultado para esta métrica. Registra ganadores de sets o prueba con «Participaciones».'
            }
            compact
          />
        ) : (
          <>
            <div className="podium" aria-label="Podio del ranking">
              {podium.map((row, i) => (
                <Link key={row.playerId} to={`/jugadores/${row.playerId}`} className={`podium-card podium-${i + 1}`}>
                  <span className="podium-rank" aria-hidden="true">
                    {i === 0 ? <Crown size={20} /> : i === 1 ? <Medal size={18} /> : <Award size={18} />}
                    <span>{row.rank}°</span>
                  </span>
                  <PlayerAvatar name={row.name} size="lg" colorSeed={row.playerId} />
                  <strong className="podium-name">{row.name}</strong>
                  <span className="podium-value">{rankingValue(row, metric)}</span>
                  <small>
                    {row.matchesPlayed} PJ · {formatPct(row.winPct)} vict.
                  </small>
                </Link>
              ))}
            </div>

            <div className="table-wrap">
              <table className="rank-table">
                <thead>
                  <tr>
                    <th className="num">#</th>
                    <th>Jugador</th>
                    <th className="num">PJ</th>
                    <th className="num">G</th>
                    <th className="num">E</th>
                    <th className="num">P</th>
                    <th className={`num${metric === 'winPct' ? ' is-metric' : ''}`}>% Vic.</th>
                    <th className="num">Sets</th>
                    <th className={`num${metric === 'setsWon' ? ' is-metric' : ''}`}>Sets G</th>
                    <th className={`num${metric === 'wins' ? ' is-metric' : ''}`}>Victorias</th>
                    <th className={`num${metric === 'points' ? ' is-metric' : ''}`}>Puntos</th>
                    <th className={`num${metric === 'participations' ? ' is-metric' : ''}`}>Sesiones</th>
                  </tr>
                </thead>
                <tbody>
                  {ranking.map((row) => (
                    <tr key={row.playerId}>
                      <td className="num rank-pos">
                        <span className={`rank-badge${row.rank <= 3 ? ` rank-top-${row.rank}` : ''}`}>{row.rank}</span>
                      </td>
                      <td>
                        <Link to={`/jugadores/${row.playerId}`} className="rank-player">
                          <PlayerAvatar name={row.name} size="xs" colorSeed={row.playerId} />
                          <span>
                            {row.name}
                            {!row.active && <small className="muted"> · inactivo</small>}
                          </span>
                        </Link>
                      </td>
                      <td className="num">{row.matchesPlayed}</td>
                      <td className="num">{row.wins}</td>
                      <td className="num">{row.draws}</td>
                      <td className="num">{row.losses}</td>
                      <td className={`num${metric === 'winPct' ? ' is-metric' : ''}`}>{formatPct(row.winPct)}</td>
                      <td className="num">
                        {row.setsWon}-{row.setsLost}
                      </td>
                      <td className={`num${metric === 'setsWon' ? ' is-metric' : ''}`}>{row.setsWon}</td>
                      <td className={`num${metric === 'wins' ? ' is-metric' : ''}`}>{row.wins}</td>
                      <td className={`num${metric === 'points' ? ' is-metric' : ''}`}>{row.points}</td>
                      <td className={`num${metric === 'participations' ? ' is-metric' : ''}`}>{row.sessionsAttended}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <div className="info-grid">
        <div className="info-card">
          <strong>
            <Swords size={15} /> Cómo se define un partido
          </strong>
          <p>
            Gana quien sume más sets ganados entre los sets con resultado. Si ambos equipos ganan la misma cantidad de
            sets, el partido es empate.
          </p>
        </div>
        <div className="info-card">
          <strong>
            <TrendingUp size={15} /> Estadísticas por set real
          </strong>
          <p>
            Cada set suma a los jugadores que estaban en la alineación de su equipo en ese set. Si alguien entra por
            cambio, cuenta desde el set en que entró.
          </p>
        </div>
        <div className="info-card">
          <strong>
            <Award size={15} /> Puntos por sesión
          </strong>
          <p>
            Los puntos deportivos usan la configuración congelada al crear cada sesión (por defecto 3 victoria, 1 empate
            y 0 derrota). Cambiar la configuración no altera sesiones pasadas.
          </p>
        </div>
      </div>

      {ranking.length === 0 && filtered.some((s) => s.participants.length > 0) && (
        <InlineNote tone="info">
          Consejo: si aún no hay partidos con resultado, la métrica «Participaciones» sí muestra a los jugadores que ya
          asistieron a alguna sesión en este periodo.
        </InlineNote>
      )}
    </div>
  );
}
