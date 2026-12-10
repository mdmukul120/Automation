'use client';

import Link from 'next/link';
import TeamLogo from './TeamLogo';
import { formatKickoff, relativeLabel } from '@/lib/time.mjs';

const STATUS_LABEL = {
  live: 'LIVE',
  upcoming: 'UPCOMING',
  finished: 'FINISHED',
};

export default function MatchCard({ match, now }) {
  const label = STATUS_LABEL[match.status] || 'MATCH';
  const relative = relativeLabel(match, now);

  return (
    <Link href={`/watch/${match.slug}`} className="match-card" prefetch={false}>
      <div className="card-head">
        <span aria-hidden>{match.emoji}</span>
        <span className="league">{match.league || match.sportLabel}</span>
        {match.isHot ? <span className="hot">🔥 HOT</span> : null}
        <span className={`status ${match.status}`}>
          {match.status === 'live' ? <i className="dot" aria-hidden /> : null}
          {label}
        </span>
      </div>

      <div className="teams">
        <div className="team">
          <TeamLogo src={match.team1?.logo} name={match.team1?.name} />
          <span className="team-name">{match.team1?.name || 'TBA'}</span>
        </div>
        <span className="vs">VS</span>
        <div className="team">
          <TeamLogo src={match.team2?.logo} name={match.team2?.name} />
          <span className="team-name">{match.team2?.name || 'TBA'}</span>
        </div>
      </div>

      <div className="card-foot">
        <span>
          {match.status === 'live' ? '⏱ ' : match.status === 'finished' ? '✓ ' : '🕒 '}
          <strong>{relative}</strong>
        </span>
        <span className={`servers${match.serverCount ? '' : ' off'}`}>
          {match.serverCount ? `▶ ${match.serverCount} সার্ভার` : 'স্ট্রিম নেই'}
        </span>
      </div>
    </Link>
  );
}

export function KickoffLine({ match }) {
  return <span title={match.startTimeRaw || ''}>{formatKickoff(match.startTime)}</span>;
}
