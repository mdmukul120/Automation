import { itemHash, itemKey } from '@/lib/crawler.mjs';
import { getSource } from '@/lib/sources/index.mjs';
import { normalizeItem, openStore } from '@/lib/storage.mjs';

export const runtime = 'nodejs';
export const maxDuration = 60;

function authorized(request) {
  const secret = process.env.CRAWL_SECRET;
  if (!secret) return true; // no secret configured → rely on Vercel cron header / same-origin
  const header = request.headers.get('x-crawl-token') || '';
  const bearer = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const { searchParams } = new URL(request.url);
  return header === secret || bearer === secret || searchParams.get('token') === secret;
}

/**
 * On-demand crawl endpoint, used by:
 *   - Vercel Cron (GET with x-vercel-cron: 1)
 *   - GitHub Actions (POST with X-Crawl-Token)
 *   - manual POST from the dashboard
 *
 * GET  /api/crawl            crawl one slice (best for the 60s function limit)
 * POST /api/crawl {section}  body may select a section
 *
 * Each call advances a rotating cursor, so repeated invocations cover every
 * section without ever timing out.
 */
export async function GET(request) {
  return handle(request);
}

export async function POST(request) {
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const { searchParams } = new URL(request.url);
  if (body.section) searchParams.set('section', body.section);
  return handle(request);
}

async function handle(request) {
  const isCron = request.headers.get('x-vercel-cron') === '1' || request.headers.get('x-vercel-cron');
  if (!isCron && !authorized(request)) {
    return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const startedAt = new Date();
  const store = await openStore();
  const fresh = searchParams.get('fresh') === '1'; // ignore edge cache when testing manually
  const debug = searchParams.get('debug') === '1';
  const debugLog = [];
  const collect = (line) => {
    if (debug && debugLog.length < 80) debugLog.push(String(line));
  };
  const index = (await store.getIndex()) || { sections: [], runs: [] };
  const source = await getSource();

  // health probe: how many items does each collection expose?  (?probe=1 or ?probe=a,b)
  if (searchParams.has('probe')) {
    const value = searchParams.get('probe') || '';
    const list = value && value !== '1' ? value.split(',').filter(Boolean) : source.collections();
    const results = [];
    for (const c of list) results.push(await source.probe(c));
    return Response.json({ ok: true, source: source.name, collections: results });
  }

  let sections = await source.discoverSections().catch(() => []);
  if (!sections.length) sections = index.sections || [];

  const explicit = searchParams.get('section');
  // A cron run has ~60s: crawl as many sections as fit, then stop cleanly.
  const budgetMs = Math.max(5, Number(process.env.CRAWL_BUDGET_SECONDS || 45)) * 1000;
  const deadline = startedAt.getTime() + budgetMs;
  const perRun = isCron
    ? Math.max(1, sections.length)
    : Math.max(1, Number(process.env.CRAWL_SECTIONS_PER_RUN || 1));

  let picked;
  if (explicit) {
    picked = sections.filter((s) => s.slug === explicit);
  } else {
    // rotate deterministically by time slot, so cron runs cover every section
    // (the in-memory cursor is lost between serverless invocations)
    const slot = Math.floor(Date.now() / (30 * 60 * 1000));
    const cursor = (slot + Number(index.cursor || 0)) % Math.max(1, sections.length);
    // wrap around the section list so a sweep always starts where the last one ended
    picked = Array.from({ length: Math.min(perRun, sections.length) }, (_, i) => sections[(cursor + i) % sections.length]);
    index.cursor = (cursor + picked.length) % Math.max(1, sections.length);
  }

  const results = [];
  for (const section of picked) {
    if (results.length && Date.now() > deadline) break;
    const existing = await store.getSectionItems(section.slug);
    const knownTotal = (await store.countSectionItems?.(section.slug)) ?? existing.length;
    // Skip items checked recently, but re-check older ones so changed details
    // (new files, better quality, extra links) are picked up on later sweeps.
    const refreshDays = Math.max(0, Number(process.env.ARCHIVE_REFRESH_DAYS || 5));
    const cutoff = Date.now() - refreshDays * 86400000;
    const ages = (await store.sectionUrlAge?.(section.slug)) || new Map(existing.map((i) => [i.url, i.last_seen]));
    const seen = new Set();
    for (const [url, lastSeen] of ages) {
      const ts = lastSeen ? new Date(lastSeen).getTime() : 0;
      if (ts >= cutoff) seen.add(url);
    }
    const byId = new Map(existing.map((i) => [i.id, i]));
    const buffer = [];
    try {
      const { pages, items } = await source.crawlSection(
        section,
        async (item) => {
          const id = itemKey(section.slug, item.url);
          const prev = byId.get(id);
          const normalized = normalizeItem({ ...item, id, hash: itemHash(item) }, prev);
          byId.set(id, normalized);
          buffer.push(normalized);
          if (buffer.length >= 20) await store.putItems(buffer.splice(0, buffer.length));
        },
        collect,
        {
          seenUrls: seen,
          knownCount: knownTotal,
          // start after what we already have so repeated runs keep discovering
          startPage: Math.max(1, Math.floor(knownTotal / Math.max(1, Number(process.env.ARCHIVE_ROWS || 50)))),
        },
      );
      await store.putItems(buffer.splice(0, buffer.length));
      const all = [...byId.values()];
      const meta = (index.sections || []).find((s) => s.slug === section.slug) || { slug: section.slug };
      Object.assign(meta, {
        slug: section.slug,
        source: source.name,
        name: section.name || meta.name || section.slug,
        url: section.url,
        item_count: Math.max(knownTotal, all.length),
        with_links: meta.with_links ?? all.filter((i) => i.has_media).length,
        last_crawled: new Date().toISOString(),
      });
      const stats = (await store.statsSection?.(section.slug)) || null;
      if (stats) {
        meta.item_count = stats.total;
        meta.with_links = stats.with_links;
      }
      index.sections = [...(index.sections || []).filter((s) => s.slug !== section.slug), meta];
      results.push({ section: section.slug, ok: true, pages, items });
    } catch (err) {
      results.push({ section: section.slug, ok: false, error: err.message });
    }
  }

  index.generated_at = new Date().toISOString();
  index.totals = {
    sections: index.sections?.length || 0,
    items: (index.sections || []).reduce((n, s) => n + (s.item_count || 0), 0),
    with_links: (index.sections || []).reduce((n, s) => n + (s.with_links || 0), 0),
  };
  const run = {
    started_at: startedAt.toISOString(),
    finished_at: new Date().toISOString(),
    trigger: isCron ? 'cron' : 'manual',
    base_url: source.baseUrl,
    sections_total: picked.length,
    sections_ok: results.filter((r) => r.ok).length,
    items_seen: results.reduce((n, r) => n + (r.items || 0), 0),
    details: results,
  };
  await store.saveIndex(index);
  await store.recordRun(run); // appends the run once (json) / inserts a row (supabase)

  return Response.json(
    {
      ok: true,
      driver: store.driver,
      run,
      sections_remaining: (index.sections?.length || 0) - results.length,
      ...(debug ? { log: debugLog } : {}),
    },
    { headers: fresh ? { 'cache-control': 'no-store' } : {} },
  );
}
