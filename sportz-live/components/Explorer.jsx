'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import SiteHeader from './SiteHeader';
import Ticker from './Ticker';
import MatchCard from './MatchCard';
import { formatClock } from '@/lib/time.mjs';

const TABS = [
  { key: 'all', label: 'সব' },
  { key: 'live', label: 'লাইভ' },
  { key: 'upcoming', label: 'আসছে' },
  { key: 'finished', label: 'শেষ' },
];

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export default function Explorer({ initialMatches, initialSources, updatedAt, degraded }) {
  const [matches, setMatches] = useState(initialMatches || []);
  const [sources, setSources] = useState(initialSources || []);
  const [lastUpdate, setLastUpdate] = useState(updatedAt);
  const [fallbackMode, setFallbackMode] = useState(Boolean(degraded));
  const [tab, setTab] = useState('all');
  const [sport, setSport] = useState('all');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(null);

  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 20000);
    return () => clearInterval(id);
  }, []);

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/matches', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (Array.isArray(data.matches) && data.matches.length > 0) {
        setMatches(data.matches);
        setSources(data.sources || []);
        setLastUpdate(data.updatedAt);
        setFallbackMode(Boolean(data.degraded));
      }
    } catch {
      /* keep the previous list — the page never goes blank */
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const id = setInterval(refresh, 60000);
    return () => clearInterval(id);
  }, [refresh]);

  const counts = useMemo(() => {
    const base = { all: matches.length, live: 0, upcoming: 0, finished: 0 };
    for (const match of matches) base[match.status] = (base[match.status] || 0) + 1;
    return base;
  }, [matches]);

  const sports = useMemo(() => {
    const map = new Map();
    for (const match of matches) {
      const key = match.sportLabel || 'Other';
      const entry = map.get(key) || { key, emoji: match.emoji, count: 0, live: 0 };
      entry.count += 1;
      if (match.status === 'live') entry.live += 1;
      map.set(key, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.live - a.live || b.count - a.count);
  }, [matches]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return matches.filter((match) => {
      if (tab !== 'all' && match.status !== tab) return false;
      if (sport !== 'all' && (match.sportLabel || 'Other') !== sport) return false;
      if (!needle) return true;
      return [match.title, match.league, match.sportLabel, match.team1?.name, match.team2?.name]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    });
  }, [matches, tab, sport, query]);

  const updatedLabel = lastUpdate ? formatClock(lastUpdate) : '—';

  return (
    <>
      <SiteHeader onRefresh={refresh} refreshing={busy} />
      <Ticker matches={matches} />

      <main className="shell">
        <section className="page-intro">
          <div>
            <h1>
              লাইভ <span>স্পোর্টস</span> হাব
            </h1>
            <p>
              সব লাইভ ও আপকামিং ম্যাচ এক পেজে — একাধিক সার্ভার, টিম লোগো আর লাইভ টাইমার সহ। কোনো বিজ্ঞাপন,
              পপ-আপ বা লিংক শর্টনার নেই।
            </p>
          </div>
          <div className="stat-strip">
            <div className="stat live">
              <b>{counts.live}</b>
              <span>লাইভ</span>
            </div>
            <div className="stat upcoming">
              <b>{counts.upcoming}</b>
              <span>আসছে</span>
            </div>
            <div className="stat">
              <b>{counts.all}</b>
              <span>মোট ম্যাচ</span>
            </div>
          </div>
        </section>

        <section className="controls" aria-label="ফিল্টার">
          <div className="control-row">
            <div className="tabs" role="tablist">
              {TABS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.key}
                  className={`tab${tab === item.key ? ' active' : ''}`}
                  onClick={() => setTab(item.key)}
                >
                  {item.label}
                  <small>{counts[item.key] ?? 0}</small>
                </button>
              ))}
            </div>

            <label className="search">
              <SearchIcon />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="টিম, লিগ বা ম্যাচ খুঁজুন…"
                aria-label="ম্যাচ খুঁজুন"
              />
            </label>
          </div>

          <div className="chips">
            <button
              type="button"
              className={`chip${sport === 'all' ? ' active' : ''}`}
              onClick={() => setSport('all')}
            >
              🏟️ সব স্পোর্ট <b>{counts.all}</b>
            </button>
            {sports.map((item) => (
              <button
                key={item.key}
                type="button"
                className={`chip${sport === item.key ? ' active' : ''}`}
                onClick={() => setSport(item.key)}
              >
                <span aria-hidden>{item.emoji}</span> {item.key} <b>{item.count}</b>
              </button>
            ))}
          </div>
        </section>

        {fallbackMode ? (
          <div className="notice">
            <span aria-hidden>⚠️</span>
            <span>
              লাইভ ফিডে এখন পৌঁছানো যাচ্ছে না — বান্ডল করা শেষ স্ন্যাপশট দেখানো হচ্ছে। রিফ্রেশ বাটনে আবার চেষ্টা করুন।
            </span>
          </div>
        ) : null}

        {visible.length === 0 ? (
          <div className="empty">
            <div className="em">🔍</div>
            <h3>কোনো ম্যাচ পাওয়া যায়নি</h3>
            <p>ফিল্টার বদল করুন বা অন্য কিছু লিখে খুঁজুন। নতুন ম্যাচ প্রতি মিনিটে যোগ হচ্ছে।</p>
          </div>
        ) : (
          <div className="match-grid">
            {visible.map((match) => (
              <MatchCard key={match.slug} match={match} now={now} />
            ))}
          </div>
        )}

        <p style={{ color: 'var(--muted)', fontSize: '0.76rem', marginTop: 22 }}>
          সর্বশেষ আপডেট: {updatedLabel} (ঢাকা সময়) · সোর্স:{' '}
          {sources.map((s) => `${s.ok ? '🟢' : '🔴'} ${s.label} (${s.count})`).join(' · ') || '—'}
        </p>
      </main>
    </>
  );
}
