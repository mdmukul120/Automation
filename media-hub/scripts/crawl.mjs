#!/usr/bin/env node
// Crawl orchestrator.
//
//   node scripts/crawl.mjs                 # every section
//   node scripts/crawl.mjs --section moviesmod --section uhd
//   node scripts/crawl.mjs --max-pages 3   # quick test run
//   node scripts/crawl.mjs --dry            # discover sections, print them, write nothing

import '../lib/env.mjs';
import { itemHash, itemKey } from '../lib/crawler.mjs';
import { getSource } from '../lib/sources/index.mjs';
import { normalizeItem, openStore } from '../lib/storage.mjs';

const args = process.argv.slice(2);
const flag = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return def;
  const next = args[i + 1];
  return next && !next.startsWith('--') ? next : true;
};
const multi = (name) => args.reduce((acc, a, i) => (a === `--${name}` && args[i + 1] && !args[i + 1].startsWith('--') ? [...acc, args[i + 1]] : acc), []);

const onlySections = multi('section');
const dry = Boolean(flag('dry', false));
const maxPages = flag('max-pages', null);

if (maxPages) process.env.CRAWLER_MAX_PAGES = String(maxPages);

function log(msg) {
  console.log(msg);
}

async function main() {
  const startedAt = new Date();
  const source = await getSource();
  const siteBase = () => source.baseUrl;
  log(`[crawl] source=${source.name} base=${siteBase()} dry=${dry}`);

  const discovered = await source.discoverSections().catch((e) => {
    log(`[crawl] section discovery failed: ${e.message}`);
    return [];
  });
  log(`[crawl] discovered ${discovered.length} section(s): ${discovered.map((s) => s.slug).join(', ') || 'none'}`);

  if (dry) {
    log(JSON.stringify(discovered, null, 2));
    if (!discovered.length) process.exitCode = 1;
    return;
  }

  const store = await openStore();
  log(`[crawl] storage driver: ${store.driver}`);

  const index = (await store.getIndex()) || { sections: [], runs: [], generated_at: null };
  const known = new Map((index.sections || []).map((s) => [s.slug, s]));

  let sections = discovered;
  if (onlySections.length) sections = sections.filter((s) => onlySections.includes(s.slug));
  if (!sections.length) {
    // keep previously known sections so a broken home page never empties the API
    sections = (index.sections || []).map((s) => ({ ...s, fromIndex: true }));
    log(`[crawl] falling back to ${sections.length} known section(s) from the index`);
  }
  // never lose a section that was seen before
  for (const s of index.sections || []) if (!sections.find((x) => x.slug === s.slug)) sections.push({ ...s, fromIndex: true });

  const run = {
    started_at: startedAt.toISOString(),
    finished_at: null,
    base_url: siteBase(),
    sections_total: sections.length,
    sections_ok: 0,
    pages: 0,
    items_seen: 0,
    items_new: 0,
    items_updated: 0,
    items_unchanged: 0,
    errors: [],
  };

  for (const section of sections) {
    log(`\n[crawl] section "${section.slug}" (${section.name})`);
    const existingItems = await store.getSectionItems(section.slug);
    const existingById = new Map(existingItems.map((i) => [i.id, i]));
    const buffer = [];
    const stats = { new: 0, updated: 0, unchanged: 0 };

    const flush = async (force = false) => {
      if (!buffer.length) return;
      await store.putItems(buffer.splice(0, buffer.length));
      if (store.driver === 'json') await store.flush();
    };

    try {
      const { pages, items } = await source.crawlSection(
        section,
        async (item) => {
          const id = itemKey(section.slug, item.url);
          const prev = existingById.get(id);
          const hash = itemHash(item);
          const normalized = normalizeItem({ ...item, id, hash }, prev);
          if (!prev) stats.new += 1;
          else if (prev.hash !== hash) stats.updated += 1;
          else stats.unchanged += 1;
          existingById.set(id, normalized);
          buffer.push(normalized);
          run.items_seen += 1;
          if (buffer.length >= 25) await flush();
        },
        (m) => log(m),
        { seenUrls: new Set(existingItems.map((i) => i.url)) },
      );
      await flush();
      run.pages += pages;
      run.sections_ok += 1;

      const all = [...existingById.values()];
      known.set(section.slug, {
        slug: section.slug,
        name: section.name || known.get(section.slug)?.name || section.slug,
        url: section.url || `${siteBase()}/${section.slug}`,
        source: source.name,
        item_count: all.length,
        with_links: all.filter((i) => i.has_media).length,
        last_crawled: new Date().toISOString(),
        stats: { pages, items },
      });
      log(`[crawl]   done: ${items} items in ${pages} page(s) — +${stats.new} new, ~${stats.updated} updated, ${stats.unchanged} unchanged`);
    } catch (err) {
      log(`[crawl]   FAILED: ${err.message}`);
      run.errors.push({ section: section.slug, error: err.message });
      const previous = known.get(section.slug);
      if (previous) known.set(section.slug, { ...previous, last_error: err.message });
      await flush();
    }
    run.items_new += stats.new;
    run.items_updated += stats.updated;
    run.items_unchanged += stats.unchanged;
  }

  index.generated_at = new Date().toISOString();
  index.base_url = siteBase();
  index.sections = [...known.values()].sort((a, b) => a.name.localeCompare(b.name));
  index.totals = {
    sections: index.sections.length,
    items: index.sections.reduce((n, s) => n + (s.item_count || 0), 0),
    with_links: index.sections.reduce((n, s) => n + (s.with_links || 0), 0),
  };
  run.finished_at = new Date().toISOString();
  await store.saveIndex(index);
  await store.recordRun(run); // appends the run once (json) / inserts a row (supabase)

  log(`\n[crawl] finished in ${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
  log(`[crawl] totals: ${index.totals.items} items across ${index.totals.sections} sections (${index.totals.with_links} with media links)`);
  if (run.errors.length) {
    log(`[crawl] ${run.errors.length} section error(s)`);
    process.exitCode = 0; // partial failures must not fail the cron job
  }
}

main().catch((err) => {
  console.error('[crawl] fatal:', err);
  process.exit(1);
});
