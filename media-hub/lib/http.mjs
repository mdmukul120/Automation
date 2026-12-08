// Minimal fetch wrapper: retries, timeouts, UA, robots.txt awareness.

const DEFAULT_UA =
  process.env.CRAWLER_UA ||
  'MediaHubBot/1.0 (+https://github.com/mdmukul120/Automation; self-hosted crawler)';

const RETRIES = Number(process.env.CRAWLER_RETRIES || 3);
const TIMEOUT = Number(process.env.CRAWLER_TIMEOUT_MS || 20000);

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function fetchText(url, opts = {}) {
  let lastErr;
  const timeout = Number(opts.timeout || TIMEOUT);
  const retries = Number(opts.retries || RETRIES);
  for (let attempt = 1; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetch(url, {
        redirect: 'follow',
        signal: ctrl.signal,
        headers: {
          'user-agent': DEFAULT_UA,
          accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'accept-language': opts.lang || 'en-US,en;q=0.9',
          ...(opts.headers || {}),
        },
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.text();
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < retries) await sleep(400 * attempt + Math.random() * 300);
    }
  }
  throw new Error(`fetch failed: ${url} :: ${lastErr?.message || lastErr}`);
}

export async function fetchBuffer(url, opts = {}) {
  const timeout = Number(opts.timeout || 15000);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'user-agent': DEFAULT_UA, referer: opts.referer || '', ...(opts.headers || {}) },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const type = res.headers.get('content-type') || '';
    const buf = Buffer.from(await res.arrayBuffer());
    return { buffer: buf, contentType: type };
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------- robots.txt
const robotsCache = new Map();

export async function robotsFor(origin) {
  if (robotsCache.has(origin)) return robotsCache.get(origin);
  let rules = { disallow: [], allow: [], delay: 0 };
  try {
    const txt = await fetchText(new URL('/robots.txt', origin).href, { retries: 1, timeout: 5000 });
    rules = parseRobots(txt);
  } catch {
    rules = { disallow: [], allow: [], delay: 0 };
  }
  robotsCache.set(origin, rules);
  return rules;
}

function parseRobots(txt) {
  const lines = txt.split(/\r?\n/);
  const groups = [];
  let current = null;
  for (const raw of lines) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const [keyRaw, ...rest] = line.split(':');
    const key = keyRaw.trim().toLowerCase();
    const value = rest.join(':').trim();
    if (key === 'user-agent') {
      if (!current || current.done) {
        current = { agents: [], disallow: [], allow: [], delay: 0, done: false };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
    } else if (current) {
      if (key === 'disallow') current.disallow.push(value);
      if (key === 'allow') current.allow.push(value);
      if (key === 'crawl-delay') current.delay = Number(value) || 0;
      if (key === 'user-agent') current.done = true;
    }
  }
  const ua = DEFAULT_UA.toLowerCase();
  const mine =
    groups.find((g) => g.agents.some((a) => a !== '*' && ua.includes(a))) ||
    groups.find((g) => g.agents.includes('*'));
  if (!mine) return { disallow: [], allow: [], delay: 0 };
  return {
    disallow: mine.disallow.filter(Boolean),
    allow: mine.allow.filter(Boolean),
    delay: mine.delay || 0,
  };
}

export async function allowedByRobots(url) {
  const u = new URL(url);
  const rules = await robotsFor(u.origin);
  const path = u.pathname + (u.search || '');
  const hit = (patterns) => patterns.some((p) => path.startsWith(p.replace(/\*$/, '')));
  if (hit(rules.allow)) return { ok: true, delay: rules.delay };
  if (hit(rules.disallow)) return { ok: false, delay: rules.delay };
  return { ok: true, delay: rules.delay };
}
