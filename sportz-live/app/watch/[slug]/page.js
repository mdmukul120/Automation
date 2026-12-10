import Link from 'next/link';
import { notFound } from 'next/navigation';
import Player from '@/components/Player';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import MatchCard from '@/components/MatchCard';
import { getMatch, loadMatches, toCard } from '@/lib/feeds.mjs';
import { formatKickoff } from '@/lib/time.mjs';
import { proxify } from '@/lib/streams.mjs';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const match = await getMatch(decodeURIComponent(slug));
  if (!match) return { title: 'ম্যাচ পাওয়া যায়নি' };
  const title = `${match.team1?.name} vs ${match.team2?.name}`;
  const description = `${title} — ${match.league || match.sportLabel} লাইভ স্ট্রিম, ${match.serverCount} সার্ভার, বিজ্ঞাপনমুক্ত।`;
  return {
    title,
    description,
    alternates: { canonical: `/watch/${match.slug}` },
    openGraph: { title, description, url: `/watch/${match.slug}` },
    twitter: { card: 'summary', title, description },
  };
}

const STATUS_TEXT = { live: 'LIVE', upcoming: 'UPCOMING', finished: 'FINISHED' };

export default async function WatchPage({ params }) {
  const { slug } = await params;
  const match = await getMatch(decodeURIComponent(slug));
  if (!match) notFound();

  const { matches, sources } = await loadMatches();
  const related = matches
    .filter((item) => item.slug !== match.slug && item.sportLabel === match.sportLabel)
    .slice(0, 4)
    .map(toCard);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SportsEvent',
    name: match.title,
    sport: match.sportLabel,
    startDate: match.startTime || undefined,
    eventStatus: match.status === 'finished' ? 'https://schema.org/EventScheduled' : 'https://schema.org/EventScheduled',
    competitor: [match.team1?.name, match.team2?.name].filter(Boolean).map((name) => ({
      '@type': 'SportsTeam',
      name,
    })),
    location: { '@type': 'VirtualLocation', url: `/watch/${match.slug}` },
  };

  return (
    <>
      <SiteHeader />

      <main className="shell">
        <nav className="breadcrumbs" aria-label="breadcrumb">
          <Link href="/">স্পোর্টজ</Link>
          <span aria-hidden>/</span>
          <span>{match.sportLabel}</span>
          <span aria-hidden>/</span>
          <span>{match.team1?.name} vs {match.team2?.name}</span>
        </nav>

        <div className="watch-title">
          <h1>
            {match.team1?.name} <span style={{ color: 'var(--muted)' }}>vs</span> {match.team2?.name}
          </h1>
          <span className={`status ${match.status}`}>
            {match.status === 'live' ? <i className="dot" aria-hidden /> : null}
            {STATUS_TEXT[match.status]}
          </span>
          {match.isHot ? <span className="hot">🔥 HOT</span> : null}
        </div>

        <div className="watch-sub">
          <span>
            {match.emoji} {match.league || match.sportLabel}
          </span>
          <span aria-hidden>•</span>
          <span>🕒 {formatKickoff(match.startTime)}</span>
          <span aria-hidden>•</span>
          <span>▶ {match.serverCount} সার্ভার</span>
          {match.sources?.length ? (
            <>
              <span aria-hidden>•</span>
              <span>সোর্স: {match.sources.join(' + ')}</span>
            </>
          ) : null}
        </div>

        <div className="watch">
          <div>
            <Player
          match={{
            ...match,
            servers: match.servers.map((server) => ({
              ...server,
              proxyUrl: proxify(server.url, { ua: server.userAgent, ref: server.referer }),
            })),
          }}
        />

            <div className="side-card" style={{ marginTop: 16 }}>
              <div className="panel-title">ম্যাচ তথ্য</div>
              <div className="kv">
                <span>টুর্নামেন্ট</span>
                <b>{match.league || '—'}</b>
              </div>
              <div className="kv">
                <span>স্পোর্ট</span>
                <b>{match.sportLabel}</b>
              </div>
              <div className="kv">
                <span>শুরুর সময় (ঢাকা)</span>
                <b>{formatKickoff(match.startTime)}</b>
              </div>
              <div className="kv">
                <span>অবস্থা</span>
                <b>{STATUS_TEXT[match.status]}</b>
              </div>
              <div className="kv">
                <span>সার্ভার</span>
                <b>{match.serverCount}</b>
              </div>
            </div>
          </div>

          <aside>
            <div className="side-card">
              <div className="panel-title">কেন এই পেজ</div>
              <div className="notice good">
                <span aria-hidden>✅</span>
                <span>
                  কোনো বিজ্ঞাপন স্ক্রিপ্ট, পপ-আপ বা রিডাইরেক্ট নেই। সার্ভার লিস্ট সরাসরি পাবলিক ফিড থেকে সার্ভার-সাইডে
                  বানানো — তাই পেজ দ্রুত এবং crawlable।
                </span>
              </div>
              <a className="pbtn" href="/api/playlist" style={{ justifyContent: 'center' }}>
                ⬇ M3U প্লেলিস্ট (VLC / TV)
              </a>
              <a className="pbtn" href={`/api/matches/${match.slug}`} style={{ justifyContent: 'center' }}>
                {'{ }'} ম্যাচ JSON
              </a>
              <Link className="pbtn" href="/" style={{ justifyContent: 'center' }}>
                ← সব ম্যাচ
              </Link>
            </div>

            <div className="side-card">
              <div className="panel-title">ফিড স্ট্যাটাস</div>
              {sources.map((source) => (
                <div className="kv" key={source.key}>
                  <span>{source.label}</span>
                  <b style={{ color: source.ok ? '#8ff0be' : '#ff9aa8' }}>
                    {source.ok ? `${source.count} ম্যাচ` : 'আপাতত বন্ধ'}
                  </b>
                </div>
              ))}
            </div>
          </aside>
        </div>

        {related.length > 0 ? (
          <section className="related">
            <h2>একই স্পোর্টের অন্য ম্যাচ</h2>
            <div className="match-grid">
              {related.map((item) => (
                <MatchCard key={item.slug} match={item} now={null} />
              ))}
            </div>
          </section>
        ) : null}
      </main>

      <SiteFooter sources={sources} />

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </>
  );
}
