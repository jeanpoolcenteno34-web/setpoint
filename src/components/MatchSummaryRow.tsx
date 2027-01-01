import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatTime } from '../domain/dates';
import { getPlayedSets, matchOutcome, setWinnerSide } from '../domain/stats';
import { teamColor } from '../domain/teams';
import type { Match, Session } from '../domain/types';

export function MatchSummaryRow({
  session,
  match,
  linkToDetail = true,
}: {
  session: Session;
  match: Match;
  linkToDetail?: boolean;
}) {
  const teamA = session.teams.find((t) => t.id === match.teamAId);
  const teamB = session.teams.find((t) => t.id === match.teamBId);
  const out = matchOutcome(match);
  const played = getPlayedSets(match);
  const colorA = teamColor(teamA?.colorIndex ?? 0);
  const colorB = teamColor(teamB?.colorIndex ?? 1);
  const winnerName = out.winnerSide === 'A' ? teamA?.name ?? 'Equipo A' : teamB?.name ?? 'Equipo B';

  const body = (
    <>
      <div className="match-row-top">
        <span className="match-row-name">{match.name}</span>
        <span className="match-row-time">{formatTime(match.scheduledAt)}</span>
      </div>
      <div className="match-row-body">
        <div className={`match-team${out.winnerSide === 'A' ? ' is-winner' : ''}`}>
          <span className="team-dot" style={{ background: colorA.solid }} />
          <span className="match-team-name">{teamA?.name ?? 'Equipo A'}</span>
        </div>
        <div className="match-score" aria-label={`Sets ${out.setsA} a ${out.setsB}`}>
          <strong>{out.hasResult ? out.setsA : '–'}</strong>
          <span>:</span>
          <strong>{out.hasResult ? out.setsB : '–'}</strong>
        </div>
        <div className={`match-team is-right${out.winnerSide === 'B' ? ' is-winner' : ''}`}>
          <span className="match-team-name">{teamB?.name ?? 'Equipo B'}</span>
          <span className="team-dot" style={{ background: colorB.solid }} />
        </div>
      </div>
      {played.length > 0 && (
        <div className="match-sets-line">
          {played.map((s) => {
            const w = setWinnerSide(s);
            const winnerName = w === 'A' ? teamA?.name ?? 'Equipo A' : teamB?.name ?? 'Equipo B';
            return (
              <span key={s.id} className="mini-set">
                Set {s.number}: ganó {winnerName}
              </span>
            );
          })}
        </div>
      )}
      <div className="match-row-foot">
        <span
          className={`chip ${
            !out.hasResult ? 'chip-neutral' : out.isDraw ? 'chip-warning' : 'chip-info'
          }`}
        >
          {!out.hasResult
            ? match.sets.length === 0
              ? 'Sin sets'
              : `${match.sets.length} set${match.sets.length === 1 ? '' : 's'} por jugar`
            : out.isDraw
              ? 'Empate'
              : `Gana ${winnerName}`}
        </span>
        <span className="match-row-status">
          {played.length} de {match.sets.length} sets
        </span>
      </div>
    </>
  );

  if (!linkToDetail) return <div className="match-row">{body}</div>;
  return (
    <Link to={`/sesion/${session.id}/partido/${match.id}`} className="match-row match-row-link">
      {body}
      <span className="match-row-chevron" aria-hidden="true">
        <ChevronRight size={18} />
      </span>
    </Link>
  );
}
