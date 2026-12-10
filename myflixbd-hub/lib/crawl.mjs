import robotsParser from 'robots-parser';
import { listing, parseDetail, internal, detailUrl, sectionFor } from './parser.mjs';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
export async function crawl(catalog, { base = process.env.SITE_BASE_URL || 'https://myflixbd.to', budget = Number(process.env.CRAWL_REQUEST_BUDGET || 150), delay = Number(process.env.CRAWL_DELAY_MS || 1200), fetcher = fetch, checkpoint = async () => {} } = {}) {
  base = new URL(base).origin;
  if (!Number.isInteger(budget) || budget < 1 || budget > 10000) throw new Error('CRAWL_REQUEST_BUDGET must be an integer from 1 to 10000');
  if (!Number.isFinite(delay) || delay < 0) throw new Error('CRAWL_DELAY_MS must be nonnegative');
  const deadline = Date.now() + Math.max(1000, Number(process.env.CRAWL_MAX_RUNTIME_MS) || 900000);
  if (catalog.source !== base && catalog.items.length) throw new Error('Use a fresh catalog when changing source');
  catalog.source = base;
  const state = catalog.crawl;
  const run = { started_at: new Date().toISOString(), requests: 0, succeeded: 0, errors: [] };
  const get = async url => {
    let last;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await pause(delay);
        const response = await fetcher(url, { redirect: 'manual', signal: AbortSignal.timeout(Number(process.env.CRAWL_TIMEOUT_MS || 20000)), headers: { 'user-agent': 'MediaCatalogBot/1.0', accept: 'text/html,application/xml,text/plain' } });
        if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status} (redirects are not followed)`), { status: response.status });
        return await response.text();
      } catch (e) { if (e.status === 404) throw e; last = e; if (attempt < 2) await pause(delay * (attempt + 1)); }
    }
    throw last;
  };
  // Fail closed when robots.txt cannot be read; a 404 means there are no rules.
  let robotText;
  try {
    const res = await fetcher(`${base}/robots.txt`, { redirect: 'manual', signal: AbortSignal.timeout(10000), headers: { 'user-agent': 'MediaCatalogBot/1.0' } });
    if (res.status === 404) robotText = '';
    else if (res.ok) robotText = await res.text();
    else throw new Error(`robots.txt HTTP ${res.status}`);
  } catch (e) { throw new Error(`Cannot verify robots.txt: ${e.message}`); }
  const robots = robotsParser(`${base}/robots.txt`, robotText);
  delay = Math.max(delay, (robots.getCrawlDelay('MediaCatalogBot') || 0) * 1000);
  if (!state.queue.length) {
    state.cycle++;
    state.seen = [];
    const seeds = [`${base}/`, `${base}/movie/`, `${base}/tv-show/`, `${base}/wp-sitemap.xml`, `${base}/sitemap_index.xml`, ...robots.getSitemaps().filter(u => internal(u, base))];
    state.queue = [...new Set(seeds)].map(url => ({ url, kind: 'page', attempts: 0, optional: /\.xml$/.test(url) }));
    for (const f of state.failures) if (!seeds.includes(f.url)) state.queue.push({ url: f.url, kind: f.kind, attempts: 0 });
    // Revisit all known titles each cycle so episode updates are not skipped.
    state.queue.push(...catalog.items.map(i => ({ url: i.url, kind: 'detail', attempts: 0 })));
  }
  const seen = new Set(state.seen), queued = new Set(state.queue.map(t => t.url));
  const items = new Map(catalog.items.map(i => [i.url, i]));
  const sections = new Map(catalog.sections.map(s => [s.slug, s]));
  function enqueue(url, kind) {
    if (!seen.has(url) && !queued.has(url)) { state.queue.push({ url, kind, attempts: 0 }); queued.add(url); }
  }
  const save = async () => {
    catalog.items = [...items.values()]; catalog.sections = [...sections.values()];
    state.seen = [...seen]; state.complete = !state.queue.length && !state.failures.length;
    catalog.updated_at = new Date().toISOString(); await checkpoint(catalog);
  };
  while (state.queue.length && run.requests < budget && Date.now() < deadline) {
    const task = state.queue.shift(); queued.delete(task.url);
    if (!internal(task.url, base) || seen.has(task.url)) continue;
    run.requests++;
    try {
      if (robots.isAllowed(task.url, 'MediaCatalogBot') === false) throw new Error('Disallowed by robots.txt');
      let html;
      try { html = await get(task.url); } catch (e) {
        if (task.optional && e.status === 404) { seen.add(task.url); state.failures = state.failures.filter(f => f.url !== task.url); continue; }
        throw e;
      }
      if (task.kind === 'detail') {
        const item = parseDetail(html, task.url);
        const previous = items.get(task.url);
        const sectionIds = new Set([...(previous?.sections || []), ...item.sections]);
        const { section_records, ...record } = item;
        items.set(task.url, { ...record, sections: [...sectionIds], first_seen: previous?.first_seen || record.fetched_at });
        for (const s of section_records) sections.set(s.slug, s);
      } else {
        const found = listing(html, task.url);
        for (const s of found.sections) sections.set(s.slug, s);
        for (const url of found.pages) enqueue(url, 'page');
        for (const url of found.details) {
          enqueue(url, 'detail');
          // Membership from category listings, even when detail pages omit genre links.
          if (/\/(movie-genre|tv-genre)\//.test(task.url)) {
            const s = sectionFor(task.url.replace(/page\/\d+\/?$/, ''));
            sections.set(s.slug, sections.get(s.slug) || s);
            const existing = items.get(url);
            if (existing) existing.sections = [...new Set([...existing.sections, s.slug])];
            else {
              state.memberships ||= {};
              state.memberships[url] = [...new Set([...(state.memberships[url] || []), s.slug])];
            }
          }
        }
      }
      if (detailUrl(task.url, base) && state.memberships?.[task.url]) {
        const item = items.get(task.url);
        item.sections = [...new Set([...item.sections, ...state.memberships[task.url]])];
        delete state.memberships[task.url];
      }
      seen.add(task.url);
      state.failures = state.failures.filter(f => f.url !== task.url);
      run.succeeded++;
    } catch (e) {
      const failure = { ...task, attempts: (task.attempts || 0) + 1, error: e.message, at: new Date().toISOString() };
      run.errors.push(failure);
      state.failures = [...state.failures.filter(f => f.url !== task.url), failure];
      if (failure.attempts < 3) { state.queue.push(failure); queued.add(task.url); }
    }
    if (run.requests % 10 === 0) await save();
  }
  run.finished_at = new Date().toISOString();
  state.runs = [run, ...state.runs].slice(0, 20);
  await save();
  return run;
}
