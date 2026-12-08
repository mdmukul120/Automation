// Section-aware crawler. Pure Node (fetch + cheerio), works locally, in GitHub
// Actions and inside a Vercel cron function.
//
// Flow:
//   1. read the home page -> discover every section (nav / footer / path groups)
//   2. for every section: walk the listing pages (pagination aware)
//   3. for every item: open the detail page, extract poster, meta, download /
//      stream / subtitle links and classify them
//   4. merge everything into the store (nothing found is ever dropped, existing
//      items keep the links from earlier runs when a page is temporarily down)

import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import { allowedByRobots, fetchText, sleep } from './http.mjs';
import {
  absolute,
  classifyLink,
  cleanText,
  extractEpisodeInfo,
  extractLanguages,
  extractQuality,
  extractSize,
  hostOf,
  slugify,
} from './classify.mjs';

const MAX_PAGES_PER_SECTION = Number(process.env.CRAWLER_MAX_PAGES || 40);
const MAX_ITEMS_PER_SECTION = Number(process.env.CRAWLER_MAX_ITEMS || 4000);
const CONCURRENCY = Math.max(1, Number(process.env.CRAWLER_CONCURRENCY || 4));
const SEED_SECTIONS = (process.env.CRAWLER_SECTIONS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const FOLLOW_DETAIL_PAGES = String(process.env.CRAWLER_FOLLOW_DETAILS ?? 'true') !== 'false';

export function siteBase() {
  const base = process.env.SITE_BASE_URL || 'https://chinfetcher.vercel.app';
  return base.replace(/\/+$/, '');
}

export function sameOrigin(url) {
  try {
    return new URL(url).origin === new URL(siteBase()).origin;
  } catch {
    return false;
  }
}

function sha1(input) {
  return crypto.createHash('sha1').update(String(input)).digest('hex');
}

export function itemKey(section, url) {
  // Path based, so switching domain / http→https never creates duplicates.
  let key = String(url);
  try {
    const u = new URL(url);
    key = u.pathname.replace(/\/+$/, '') + (u.search || '');
  } catch {
    /* keep raw */
  }
  return sha1(`${section}::${key}`).slice(0, 16);
}

// --------------------------------------------------------------------- helpers
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      try {
        out[index] = await fn(items[index], index);
      } catch (err) {
        out[index] = { __error: err.message, item: items[index] };
      }
    }
  });
  await Promise.all(workers);
  return out;
}

export function safeJson(str) {
  try {
    return JSON.parse(str);
  } catch {
    return null;
  }
}

// ------------------------------------------------------------ section discovery
const SECTION_LABEL_SKIP =
  /^(home|search|login|register|signup|contact|about|dmca|privacy|policy|terms|disclaimer|report|request|telegram|how to download|join|follow|more|next|prev|older|newer)/i;

const SECTION_PATH_SKIP =
  /^(home|search|login|register|signup|contact|about|dmca|privacy|policy|terms|disclaimer|report|request|telegram|page|tag|category|author|feed|rss|sitemap|wp-admin|wp-login|cdn|static|assets|uploads|img|images)/i;

/**
 * Find the top level sections of the site. Uses, in order:
 *  - CRAWLER_SECTIONS env (explicit allow list)
 *  - nav / footer / header links whose first path segment repeats
 *  - the sitemap when it points at real pages
 */
export async function discoverSections() {
  const base = siteBase();
  if (SEED_SECTIONS.length) {
    return SEED_SECTIONS.map((slug) => ({ slug, name: prettySection(slug), url: `${base}/${slug}`, explicit: true }));
  }

  const html = await fetchText(`${base}/`);
  const $ = cheerio.load(html);
  const hits = new Map();

  const containers = ['header', 'nav', 'footer', '.menu', '.navbar', '.navigation', '#menu', '.nav', 'aside'];
  const scopes = containers.map((sel) => $(sel)).filter((el) => el.length);
  if (!scopes.length) scopes.push($('body'));

  for (const scope of scopes) {
    scope.find('a[href]').each((_, el) => {
      const href = $(el).attr('href') || '';
      const url = absolute(href, base);
      if (!url || !sameOrigin(url)) return;
      const path = new URL(url).pathname.replace(/\/+$/, '');
      const seg = path.split('/').filter(Boolean)[0];
      if (!seg || seg.length > 40) return;
      if (SECTION_PATH_SKIP.test(seg)) return;
      if (SECTION_LABEL_SKIP.test(cleanText($(el).text()))) return;
      const label = cleanText($(el).text()) || prettySection(seg);
      const entry = hits.get(seg) || { slug: seg, name: label, count: 0, url: `${base}/${seg}` };
      entry.count += 1;
      if (label.length > entry.name.length) entry.name = label;
      hits.set(seg, entry);
    });
  }

  const sections = [...hits.values()].filter((s) => s.count >= 1).map(({ count, ...rest }) => rest);
  if (sections.length) return sections;

  // Fallback: sitemap URLs grouped by first path segment
  try {
    const sm = await fetchText(`${base}/sitemap.xml`);
    const $sm = cheerio.load(sm, { xmlMode: true });
    const groups = new Map();
    $sm('loc').each((_, el) => {
      const url = cleanText($sm(el).text());
      if (!sameOrigin(url)) return;
      const seg = new URL(url).pathname.split('/').filter(Boolean)[0];
      if (!seg) return;
      groups.set(seg, (groups.get(seg) || 0) + 1);
    });
    return [...groups.entries()].map(([slug]) => ({ slug, name: prettySection(slug), url: `${base}/${slug}` }));
  } catch {
    return [];
  }
}

export function prettySection(slug) {
  return slug
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

// ------------------------------------------------------------- listing crawler
function findNextPage($, currentUrl) {
  const candidates = [];
  $(`a[rel="next"], link[rel="next"], .pagination a, .pager a, a.next, a[class*="next"], a[class*="page-numbers"]`).each((_, el) => {
    const href = $(el).attr('href');
    const text = cleanText($(el).text());
    if (href) candidates.push({ href, text });
  });
  const next = candidates.find((c) => /next|›|»|→|older/i.test(c.text)) || candidates[0];
  if (next) {
    const url = absolute(next.href, currentUrl);
    if (url && url !== currentUrl) return url;
  }
  return null;
}

function extractCards($, pageUrl, sectionSlug) {
  const cards = new Map();
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href') || '';
    const url = absolute(href, pageUrl);
    if (!url || !sameOrigin(url)) return;
    if (url.replace(/#.*$/, '') === pageUrl.replace(/#.*$/, '')) return;
    if (/\.(jpg|jpeg|png|webp|gif|svg|css|js|json|xml)$/i.test(new URL(url).pathname)) return;
    if (/\/(api|admin)\//i.test(new URL(url).pathname)) return;

    const img = $(el).find('img').first();
    const poster =
      absolute(img.attr('src') || img.attr('data-src') || img.attr('data-lazy-src') || '', pageUrl) ||
      absolute(img.attr('data-srcset')?.split(' ')[0] || '', pageUrl) ||
      '';
    const heading = $(el).find('h1,h2,h3,h4,h5').first().text();
    const title = cleanText(
      heading || img.attr('alt') || $(el).attr('title') || $(el).text() || decodeURIComponentSafeSafe(new URL(url).pathname),
    );
    if (!title || title.length < 3) return;

    const existing = cards.get(url);
    if (existing) {
      if (!existing.poster && poster) existing.poster = poster;
      return;
    }
    cards.set(url, {
      url,
      title,
      poster,
      section: sectionSlug,
      quality: extractQuality(title),
      languages: extractLanguages(title),
      episode: extractEpisodeInfo(title),
      size: extractSize(title),
      listed_at: null,
    });
  });
  // Drop obvious section roots / pagination links.
  for (const [url, card] of cards) {
    const path = new URL(url).pathname.replace(/\/+$/, '');
    if (path.split('/').filter(Boolean).length < 2) cards.delete(url);
    else if (!card.poster && !/\b(19|20)\d{2}\b|\bS\d{1,2}|\bseason\b|\bepisode\b/i.test(card.title) && card.title.length < 12) {
      cards.delete(url);
    }
  }
  return [...cards.values()];
}

function decodeURIComponentSafeSafe(path) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

export async function crawlSection(section, onItem, log = () => {}) {
  const base = siteBase();
  let url = section.url || `${base}/${section.slug}`;
  let pages = 0;
  let items = 0;
  const seenPages = new Set();

  while (url && pages < MAX_PAGES_PER_SECTION && items < MAX_ITEMS_PER_SECTION) {
    if (seenPages.has(url)) break;
    seenPages.add(url);
    const gate = await allowedByRobots(url);
    if (!gate.ok) {
      log(`robots.txt disallows ${url} — section skipped`);
      break;
    }
    if (gate.delay) await sleep(gate.delay * 1000);

    let html;
    try {
      html = await fetchText(url);
    } catch (err) {
      log(`listing fetch failed (${url}): ${err.message}`);
      break;
    }
    const $ = cheerio.load(html);
    const cards = extractCards($, url, section.slug);
    pages += 1;
    log(`  page ${pages} → ${cards.length} items`);

    const slice = cards.slice(0, Math.max(0, MAX_ITEMS_PER_SECTION - items));
    const results = await mapLimit(slice, CONCURRENCY, async (card) => {
      const detail = FOLLOW_DETAIL_PAGES ? await crawlDetail(card).catch((e) => ({ ...card, error: e.message })) : card;
      return detail;
    });
    for (const item of results) {
      if (!item || item.__error) continue;
      items += 1;
      await onItem(item);
    }

    url = findNextPage($, url);
    if (url && seenPages.has(url)) url = null;
  }
  return { pages, items };
}

// -------------------------------------------------------------- detail crawler
const POSTER_HINT = /poster|cover|thumb|featured|main-image|movie-image|wp-content\/uploads/i;

export async function crawlDetail(card) {
  const html = await fetchText(card.url);
  const $ = cheerio.load(html);

  const meta = (name) =>
    cleanText($(`meta[property="${name}"], meta[name="${name}"]`).first().attr('content') || '');

  const ogImage = meta('og:image');
  const ogTitle = meta('og:title');
  const ogDesc = meta('og:description') || meta('description');

  let poster = card.poster || ogImage;
  if (!poster || !POSTER_HINT.test(poster)) {
    const imgs = [];
    $('article img, .entry-content img, .post-content img, .content img, main img').each((_, el) => {
      const src = absolute($(el).attr('src') || $(el).attr('data-src') || '', card.url);
      if (src) imgs.push(src);
    });
    if (!poster && imgs.length) poster = imgs[0];
  }

  const title = ogTitle || cleanText($('h1').first().text()) || card.title;
  const description = ogDesc || cleanText($('article p').first().text()).slice(0, 1200);

  const links = [];
  const pushLink = (href, label, ctx = {}) => {
    const rec = classifyLink(href, label, { ...ctx, base: card.url });
    if (!rec) return;
    // an explicit data-kind on the anchor wins over host heuristics
    if (ctx.kindHint && ['download', 'stream', 'embed', 'subtitle', 'torrent', 'page'].includes(ctx.kindHint)) {
      rec.kind = ctx.kindHint;
    }
    if (links.some((l) => l.url === rec.url && l.kind === rec.kind)) return;
    // Skip links that only point back into the site (nav etc.) unless they carry a file
    if (rec.kind === 'page' && sameOrigin(rec.url)) return;
    links.push(rec);
  };

  const scope = $('article, .entry-content, .post-content, .content, main').first();
  const root = scope.length ? scope : $('body');

  root.find('a[href]').each((_, el) => {
    const href = $(el).attr('href') || '';
    if (!href || href.startsWith('#') || href.startsWith('javascript')) return;
    const label = cleanText($(el).text() || $(el).attr('title') || '');
    const kindHint =
      $(el).attr('data-kind') ||
      $(el).closest('[data-kind]').attr('data-kind') ||
      '';
    pushLink(href, label, { kindHint });
  });

  // iframes and JS players → stream / embed
  root.find('iframe[src], embed[src], video[src], source[src]').each((_, el) => {
    const src = $(el).attr('src');
    if (!src) return;
    pushLink(src, $(el).attr('title') || 'embedded player', { embed: true });
  });

  // data-* magnet / file hints
  root.find('[data-href], [data-url], [data-src]').each((_, el) => {
    const value = $(el).attr('data-href') || $(el).attr('data-url');
    if (value) pushLink(value, cleanText($(el).text()));
  });

  const text = cleanText(`${title} ${description}`);
  const kinds = new Set(links.map((l) => l.kind));

  return {
    ...card,
    title,
    slug: slugify(new URL(card.url).pathname.split('/').filter(Boolean).pop() || title) || slugify(title),
    poster: poster || '',
    description,
    quality: [...new Set([...card.quality, ...extractQuality(text), ...links.flatMap((l) => l.quality)])],
    languages: [...new Set([...card.languages, ...extractLanguages(text)])],
    episode: card.episode?.season || card.episode?.episode ? card.episode : extractEpisodeInfo(text),
    size: card.size || extractSize(text),
    summary: {
      download: links.filter((l) => l.kind === 'download').length,
      stream: links.filter((l) => l.kind === 'stream' || l.kind === 'embed').length,
      subtitle: links.filter((l) => l.kind === 'subtitle').length,
      torrent: links.filter((l) => l.kind === 'torrent').length,
      hosts: [...new Set(links.map((l) => l.host))],
    },
    has_media: kinds.has('download') || kinds.has('stream') || kinds.has('embed') || kinds.has('torrent'),
    links,
    fetched_at: new Date().toISOString(),
  };
}

export function itemHash(item) {
  const payload = JSON.stringify({
    t: item.title,
    p: item.poster,
    l: (item.links || []).map((l) => [l.kind, l.url]).sort(),
  });
  return sha1(payload).slice(0, 24);
}

export { hostOf, extractSize };
