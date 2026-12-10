/**
 * Feed layer for the ad-free Sportz Live page.
 *
 * It reads BOTH public JSON endpoints that power the live match list:
 *   1. Sports_data.json  – the raw live/upcoming feed (per-match `streams[]`)
 *   2. /api/matches      – the admin worker (KV snapshot, per-match `servers[]`)
 *
 * Everything is normalised into one shape, de-duplicated by match slug and the
 * server lists are merged so a stream that only exists in one feed is not lost.
 * If every feed is unreachable the bundled snapshot (data/fallback.json) is used,
 * so the page never renders empty (the old page's single-point-of-failure).
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const FEEDS = {
  sportsJson: {
    key: 'sports-json',
    label: 'Sports_data.json',
    url:
      process.env.SPORTS_JSON_URL ||
      'https://raw.githubusercontent.com/sm-monirulislam/Upcoming-and-Live-Sports-Data/refs/heads/main/Sports_data.json',
  },
  adminApi: {
    key: 'admin-api',
    label: 'admin /api/matches',
    url: process.env.MATCHES_API_URL || 'https://admin.tollymad73.workers.dev/api/matches',
  },
};

const TZ_OFFSET = '+06:00'; // feeds publish times in Bangladesh time
const CACHE_TTL = 30_000; // ms, in-process cache (protects the upstream feeds)

/* ------------------------------------------------------------------ helpers */

const SPORT_META = {
  football: { emoji: '⚽', label: 'Football' },
  soccer: { emoji: '⚽', label: 'Football' },
  cricket: { emoji: '🏏', label: 'Cricket' },
  tennis: { emoji: '🎾', label: 'Tennis' },
  golf: { emoji: '⛳', label: 'Golf' },
  snooker: { emoji: '🎱', label: 'Snooker' },
  basketball: { emoji: '🏀', label: 'Basketball' },
  boxing: { emoji: '🥊', label: 'Boxing' },
  racing: { emoji: '🏎️', label: 'Racing' },
  'horse racing': { emoji: '🏇', label: 'Horse Racing' },
  wwe: { emoji: '🏆', label: 'WWE' },
  kabaddi: { emoji: '🤼', label: 'Kabaddi' },
  handball: { emoji: '🤾', label: 'Handball' },
  'american football': { emoji: '🏈', label: 'American Football' },
  esports: { emoji: '🎮', label: 'Esports' },
  badminton: { emoji: '🏸', label: 'Badminton' },
  hockey: { emoji: '🏑', label: 'Hockey' },
  volleyball: { emoji: '🏐', label: 'Volleyball' },
  rugby: { emoji: '🏉', label: 'Rugby' },
  cycling: { emoji: '🚴', label: 'Cycling' },
  other: { emoji: '🏟️', label: 'Other' },
};

export function sportMeta(sport) {
  const key = String(sport || 'other').trim().toLowerCase();
  return SPORT_META[key] || { emoji: '🏟️', label: titleCase(sport || 'Other') };
}

export function titleCase(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function slugify(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

/**
 * "10/12/2026 08:00:00 PM" (DD/MM/YYYY, Bangladesh feed time) -> ISO string.
 * Both upstream feeds are BD-based, so day-first is the default; the order is
 * auto-flipped when only one of the two positions can be a day.
 */
export function parseFeedTime(raw) {
  if (!raw) return null;
  const value = String(raw).trim();
  const m = value.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?$/
  );
  if (!m) {
    const direct = new Date(value);
    return Number.isNaN(direct.getTime()) ? null : direct.toISOString();
  }
  let [, dd, mm, yyyy, hh, min, ss = '00', ap] = m;
  if (Number(dd) > 12 && Number(mm) <= 12) {
    // first field can only be a day (already DD/MM)
  } else if (Number(mm) > 12 && Number(dd) <= 12) {
    // feed used MM/DD by mistake here — swap back
    [dd, mm] = [mm, dd];
  }
  let hour = Number(hh);
  if (ap) {
    const pm = ap.toLowerCase() === 'pm';
    if (pm && hour < 12) hour += 12;
    if (!pm && hour === 12) hour = 0;
  }
  const iso = `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}T${String(
    hour
  ).padStart(2, '0')}:${min}:${ss}${TZ_OFFSET}`;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function streamType(url, explicit) {
  const given = String(explicit || '').toLowerCase();
  if (given === 'mpd' || given === 'dash') return 'dash';
  if (given === 'm3u8' || given === 'hls') return 'hls';
  const clean = String(url || '').split('?')[0].toLowerCase();
  if (clean.endsWith('.mpd')) return 'dash';
  if (clean.endsWith('.m3u8')) return 'hls';
  if (clean.endsWith('.mp4')) return 'file';
  return 'auto';
}

function normalizeServer(raw, index, sourceKey) {
  if (!raw) return null;
  const url = String(raw.url || raw.stream_url || '').trim();
  if (!url) return null;
  return {
    id: `${sourceKey}-srv-${index}`,
    name: titleCase(raw.name || raw.channel_name || `Server ${index + 1}`),
    url,
    type: streamType(url, raw.type),
    drm: String(raw.drmType || (raw.kid && raw.key ? 'clearkey' : 'none')).toLowerCase(),
    kid: String(raw.kid || '').trim(),
    key: String(raw.key || '').trim(),
    userAgent: String(raw.userAgent || raw.user_agent || '').trim(),
    referer: String(raw.referer || '').trim(),
    source: sourceKey,
  };
}

function teamLogo(...candidates) {
  for (const value of candidates) {
    const logo = String(value || '').trim();
    if (logo.startsWith('http')) return logo;
  }
  return '';
}

/* ------------------------------------------------------------- normalisers */

/** Sports_data.json -> match[] */
export function fromSportsJson(payload) {
  const list = Array.isArray(payload?.matches) ? payload.matches : [];
  return list.map((entry) => {
    const info = entry.eventInfo || {};
    const title = String(entry.event_name || `${info.teamA || ''} Vs ${info.teamB || ''}`).trim();
    const league = String(info.eventName || '').trim();
    const sport = titleCase(entry.Category || 'Other');
    const status = String(entry.status || '').toUpperCase();
    return {
      slug: slugify(`${title} ${league}`),
      title,
      sport,
      league,
      team1: { name: String(info.teamA || '').trim(), logo: teamLogo(info.teamAFlag) },
      team2: { name: String(info.teamB || '').trim(), logo: teamLogo(info.teamBFlag) },
      startTime: parseFeedTime(info.startTime),
      startTimeRaw: String(info.startTime || ''),
      isLive: status === 'LIVE',
      isFinished: status === 'FINISHED' || status === 'ENDED' || status === 'FT',
      isHot: false,
      servers: (entry.streams || [])
        .map((s, i) => normalizeServer(s, i, 'sports-json'))
        .filter(Boolean),
      sources: ['sports-json'],
    };
  });
}

/** admin worker /api/matches -> match[] */
export function fromAdminApi(payload) {
  const list = Array.isArray(payload?.matches) ? payload.matches : [];
  return list.map((entry) => {
    const title = String(entry.title || '').trim();
    return {
      slug: String(entry.slug || '').trim() || slugify(`${title} ${entry.league || ''}`),
      title,
      sport: titleCase(entry.sport || 'Other'),
      league: String(entry.league || '').trim(),
      team1: {
        name: String(entry.team1?.name || '').trim(),
        logo: teamLogo(entry.team1?.logo),
      },
      team2: {
        name: String(entry.team2?.name || '').trim(),
        logo: teamLogo(entry.team2?.logo),
      },
      startTime: parseFeedTime(entry.startTime),
      startTimeRaw: String(entry.startTime || ''),
      isLive: Boolean(entry.isLive),
      isFinished: Boolean(entry.isFinished),
      isHot: Boolean(entry.isHot),
      servers: (entry.servers || [])
        .map((s, i) => normalizeServer(s, i, 'admin-api'))
        .filter(Boolean),
      sources: ['admin-api'],
    };
  });
}

const SPORT_KEYWORDS = [
  ['Golf', /\bgolf\b/i],
  ['Tennis', /\btennis\b|\batp\b|\bwta\b/i],
  ['Snooker', /\bsnooker\b|\bpool\b/i],
  ['Cricket', /\bcricket\b|\bt20\b|\bodi\b|\btest match\b|\bwicket/i],
  ['Football', /\bfootball\b|\bsoccer\b|\bvs\b.*\bfc\b/i],
  ['Basketball', /\bbasketball\b|\bnba\b|\beuroleague\b/i],
  ['American Football', /\bnfl\b|\bamerican football\b/i],
  ['Hockey', /\bnhl\b|\bhockey\b/i],
  ['Boxing', /\bboxing\b|\bufc\b|\bwwe\b|\bwrestling\b/i],
  ['Racing', /\bracing\b|\bformula\b|\bf1\b|\bmotogp\b/i],
  ['Darts', /\bdarts\b/i],
  ['Badminton', /\bbadminton\b/i],
  ['Volleyball', /\bvolleyball\b/i],
  ['Rugby', /\brugby\b/i],
  ['Kabaddi', /\bkabaddi\b/i],
  ['Cycling', /\bcycling\b|\btour de\b/i],
];

function isGenericSport(sport) {
  return !sport || /^(other|others|misc|sports?)$/i.test(String(sport).trim());
}

function preferSport(base, extra) {
  if (isGenericSport(base) && !isGenericSport(extra)) return extra;
  return base || extra;
}

/** Some upstream rows are filed under "Other"; recover the sport from the text. */
export function inferSport(sport, ...texts) {
  if (!isGenericSport(sport)) return titleCase(sport);
  const haystack = texts.filter(Boolean).join(' · ');
  for (const [name, pattern] of SPORT_KEYWORDS) {
    if (pattern.test(haystack)) return name;
  }
  return titleCase(sport || 'Other');
}

/* ------------------------------------------------------------------- merge */

function mergeMatch(base, extra) {
  const winner = (a, b) => (a && a.trim() ? a : b);
  const merged = {
    ...base,
    title: winner(base.title, extra.title),
    sport: preferSport(base.sport, extra.sport),
    league: winner(base.league, extra.league),
    team1: {
      name: winner(base.team1?.name, extra.team1?.name),
      logo: winner(base.team1?.logo, extra.team1?.logo),
    },
    team2: {
      name: winner(base.team2?.name, extra.team2?.name),
      logo: winner(base.team2?.logo, extra.team2?.logo),
    },
    startTime: base.startTime || extra.startTime,
    startTimeRaw: winner(base.startTimeRaw, extra.startTimeRaw),
    // live wins over finished/upcoming, finished wins over upcoming
    isLive: base.isLive || extra.isLive,
    isFinished: !(base.isLive || extra.isLive) && (base.isFinished || extra.isFinished),
    isHot: base.isHot || extra.isHot,
    sources: Array.from(new Set([...(base.sources || []), ...(extra.sources || [])])),
  };

  // server merge: same URL = same server, keep the richest record
  const byUrl = new Map();
  for (const server of [...(base.servers || []), ...(extra.servers || [])]) {
    const existing = byUrl.get(server.url);
    if (!existing) {
      byUrl.set(server.url, server);
      continue;
    }
    byUrl.set(server.url, {
      ...existing,
      ...Object.fromEntries(
        Object.entries(server).filter(([, v]) => v !== '' && v !== null && v !== undefined)
      ),
      // admin feed usually carries the fresher headers/keys
      userAgent: server.userAgent || existing.userAgent,
      referer: server.referer || existing.referer,
      kid: server.kid || existing.kid,
      key: server.key || existing.key,
    });
  }
  // de-duplicate by "primary url" while keeping distinct mirrors
  merged.servers = Array.from(byUrl.values());
  return merged;
}

export function mergeMatches(...lists) {
  const bySlug = new Map();
  for (const list of lists) {
    for (const match of list || []) {
      const key = match.slug;
      const existing = bySlug.get(key);
      bySlug.set(key, existing ? mergeMatch(existing, match) : match);
    }
  }
  return Array.from(bySlug.values());
}

/* ------------------------------------------------------------------ fetching */

async function fetchJson(url, { timeout = 8000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { accept: 'application/json', 'user-agent': 'sportz-live/1.0' },
      next: { revalidate: 45 },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function sortMatches(matches) {
  const weight = (m) => (m.isLive ? 0 : m.isFinished ? 2 : 1);
  return matches.sort((a, b) => {
    const byStatus = weight(a) - weight(b);
    if (byStatus !== 0) return byStatus;
    const at = a.startTime ? Date.parse(a.startTime) : 0;
    const bt = b.startTime ? Date.parse(b.startTime) : 0;
    if (a.isFinished) return bt - at; // newest finished first
    return at - bt; // soonest upcoming / longest running live first
  });
}

export function decorate(match) {
  const sport = inferSport(match.sport, match.league, match.title);
  const meta = sportMeta(sport);
  const status = match.isLive ? 'live' : match.isFinished ? 'finished' : 'upcoming';
  return {
    ...match,
    sport,
    status,
    emoji: meta.emoji,
    sportLabel: meta.label,
    serverCount: match.servers.length,
    hasStream: match.servers.length > 0,
  };
}

let memoryCache = { at: 0, value: null };

async function readFallback() {
  try {
    const file = path.join(process.cwd(), 'data', 'fallback.json');
    const raw = await readFile(file, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.matches) ? parsed : { matches: [], meta: {} };
  } catch {
    return { matches: [], meta: {} };
  }
}

/**
 * Loads + merges every feed.
 * @returns {Promise<{matches: object[], sources: object[], updatedAt: string, degraded: boolean}>}
 */
export async function loadMatches({ force = false } = {}) {
  const now = Date.now();
  if (!force && memoryCache.value && now - memoryCache.at < CACHE_TTL) {
    return memoryCache.value;
  }

  const results = await Promise.allSettled([
    fetchJson(FEEDS.sportsJson.url),
    fetchJson(FEEDS.adminApi.url),
  ]);

  const sportsJsonRes = results[0];
  const adminRes = results[1];

  const sources = [
    {
      key: FEEDS.sportsJson.key,
      label: FEEDS.sportsJson.label,
      url: FEEDS.sportsJson.url,
      ok: sportsJsonRes.status === 'fulfilled',
      count:
        sportsJsonRes.status === 'fulfilled'
          ? (sportsJsonRes.value?.matches || []).length
          : 0,
      lastUpdate:
        sportsJsonRes.status === 'fulfilled'
          ? sportsJsonRes.value?.last_update_time || ''
          : '',
      error: sportsJsonRes.status === 'rejected' ? String(sportsJsonRes.reason?.message || sportsJsonRes.reason) : '',
    },
    {
      key: FEEDS.adminApi.key,
      label: FEEDS.adminApi.label,
      url: FEEDS.adminApi.url,
      ok: adminRes.status === 'fulfilled',
      count: adminRes.status === 'fulfilled' ? (adminRes.value?.matches || []).length : 0,
      lastUpdate: adminRes.status === 'fulfilled' ? adminRes.value?.lastSync || '' : '',
      error: adminRes.status === 'rejected' ? String(adminRes.reason?.message || adminRes.reason) : '',
    },
  ];

  let matches = [];
  if (sportsJsonRes.status === 'fulfilled') {
    matches = mergeMatches(matches, fromSportsJson(sportsJsonRes.value));
  }
  if (adminRes.status === 'fulfilled') {
    matches = mergeMatches(matches, fromAdminApi(adminRes.value));
  }

  let degraded = false;
  if (matches.length === 0) {
    degraded = true;
    // data/fallback.json already holds normalised matches (built by
    // scripts/build-fallback.mjs), so it is merged as-is.
    const fallback = await readFallback();
    matches = mergeMatches(
      fallback.matches.map((match) => ({ ...match, sources: ['fallback'] }))
    );
  }

  const value = {
    matches: sortMatches(matches.map(decorate)),
    sources,
    updatedAt: new Date().toISOString(),
    degraded,
    stale: degraded ? 'Bundled snapshot (feeds unreachable)' : null,
  };

  memoryCache = { at: now, value };
  return value;
}

export async function getMatch(slug) {
  const { matches } = await loadMatches();
  return matches.find((m) => m.slug === slug) || null;
}

/** Lightweight shape used by the grid (no stream URLs => small client payload). */
export function toCard(match) {
  return {
    slug: match.slug,
    title: match.title,
    sport: match.sport,
    sportLabel: match.sportLabel,
    emoji: match.emoji,
    league: match.league,
    team1: match.team1,
    team2: match.team2,
    status: match.status,
    isHot: match.isHot,
    startTime: match.startTime,
    startTimeRaw: match.startTimeRaw,
    serverCount: match.serverCount,
  };
}
