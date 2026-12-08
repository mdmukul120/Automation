// Internet Archive adapter.
//
// Sections are archive.org collections (public domain / openly licensed media).
// Everything comes from the official JSON endpoints, so no HTML scraping:
//
//   https://archive.org/advancedsearch.php?q=collection:(feature_films)&output=json
//
// Older collections (e.g. prelinger) are stored with rank instead of addeddate,
// so the sort field is chosen per collection and cached for the run.
//   https://archive.org/metadata/<identifier>
//
// Produces the same item shape as the HTML crawler, so the store, API and
// dashboard stay identical.

import { fetchText, sleep } from '../http.mjs';
import { cleanText, extractLanguages, extractQuality, slugify } from '../classify.mjs';

const COLLECTION_NAMES = {
  feature_films: 'Public Domain Movies',
  classic_cartoons: 'Classic Cartoons',
  film_noir: 'Film Noir',
  silent_films: 'Silent Films',
  SciFi_Horror: 'Sci-Fi & Horror',
  sci_fi_horror: 'Sci-Fi & Horror',
  animationandcartoons: 'Animation',
  prelinger: 'Prelinger Archive',
  shorts: 'Short Films',
  short_films: 'Short Films',
  moviesandfilms: 'Movies & Films',
  classic_tv: 'Classic TV',
  oldtimeradio: 'Old Time Radio',
  librivoxaudio: 'Audiobooks',
  classic_tv: 'Classic TV',
  television: 'Classic TV',
  more_animation: 'More Animation',
  animation: 'Animation',
  noir: 'Film Noir',
  moviesandfilms: 'Movies & Films',
};

function apiBase() {
  return (process.env.ARCHIVE_BASE || 'https://archive.org').replace(/\/+$/, '');
}

const VIDEO_EXT = /\.(mp4|m4v|webm|ogv|mkv|avi|mov)$/i;
const SUB_EXT = /\.(srt|vtt|ass|sub)$/i;

export function collectionList() {
  return (process.env.IA_COLLECTIONS ||
    'feature_films,classic_cartoons,silent_films,SciFi_Horror,animationandcartoons,more_animation,classic_tv,prelinger')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function prettyCollection(slug) {
  return (COLLECTION_NAMES[slug] || COLLECTION_NAMES[slug.toLowerCase()] || slug.replace(/[_-]+/g, ' ')).replace(
    /\b\w/g,
    (c) => c.toUpperCase(),
  );
}

export function sectionSlug(collection) {
  return slugify(collection) || collection.toLowerCase();
}

export async function discoverSections() {
  // fold alternate spellings of the same section into one (sci-fi-horror)
  const known = new Set();
  const sections = [];
  for (const collection of collectionList()) {
    const slug = sectionSlug(collection);
    // SciFi_Horror / sci_fi_horror are the same section
    const key = slug.replace(/[^a-z0-9]/g, '');
    if (known.has(key)) continue;
    known.add(key);
    sections.push({
      slug,
      collection,
      name: prettyCollection(collection),
      url: `${apiBase()}/details/${collection}`,
    });
  }
  return sections;
}

function humanSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return null;
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = n;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

function fileUrl(identifier, name) {
  return `${apiBase()}/download/${encodeURIComponent(identifier)}/${name
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/')}`;
}

/** archive metadata sometimes holds arrays or ranges ("1926-1927") — keep one year. */
export function parseYear(value) {
  const raw = Array.isArray(value) ? value[0] : String(value ?? '').trim();
  const match = raw.match(/(1[6-9]\d{2}|20\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  return year >= 1880 && year <= 2100 ? year : null;
}

function bestQuality(text, sizeBytes, files = []) {
  const found = extractQuality(text);
  if (found.length) return found;

  // archive.org exposes height/width per derivative file
  const heights = files
    .map((f) => Number(f.height) || 0)
    .filter((h) => h > 0)
    .sort((a, b) => b - a);
  const tallest = heights[0];
  if (tallest) {
    if (tallest >= 2000) return ['2160p'];
    if (tallest >= 1000) return ['1080p'];
    if (tallest >= 700) return ['720p'];
    if (tallest >= 460) return ['480p'];
    return ['360p'];
  }

  // otherwise infer from the bitrate-ish size, only for real features
  if (sizeBytes > 3e9) return ['1080p'];
  if (sizeBytes > 1.2e9) return ['720p'];
  if (sizeBytes > 5e8) return ['480p'];
  return ['sd'];
}

async function buildItem(identifier, doc, section, sectionUrl, log) {
  const metaUrl = `${apiBase()}/metadata/${encodeURIComponent(identifier)}`;
  let json;
  try {
    json = JSON.parse(await fetchText(metaUrl, { timeout: 25000 }));
  } catch (err) {
    log(`    metadata failed for ${identifier}: ${err.message}`);
    return null;
  }

  const meta = json.metadata || {};
  const files = Array.isArray(json.files) ? json.files : [];
  const pageUrl = `https://archive.org/details/${identifier}`;
  const assetBase = `${apiBase()}/download/${encodeURIComponent(identifier)}`;

  // drop tiny uploads (fan clips, thumbnails, previews) — real films are big
  const minBytes = Number(process.env.ARCHIVE_MIN_MB || 15) * 1024 * 1024;
  const videos = files
    .filter((f) => VIDEO_EXT.test(f.name || '') && !/thumb/i.test(f.name))
    .filter((f) => (Number(f.size) || 0) >= minBytes)
    .map((f) => ({ ...f, sizeBytes: Number(f.size) || 0 }))
    .sort((a, b) => b.sizeBytes - a.sizeBytes);
  if (!videos.length) return null;

  const subs = files.filter((f) => SUB_EXT.test(f.name || ''));
  const title = cleanText(doc.title || meta.title || identifier);
  const description = cleanText(
    Array.isArray(meta.description) ? meta.description.join(' ') : meta.description || doc.description || '',
  ).slice(0, 1200);
  const biggest = videos[0].sizeBytes;

  const links = [];
  // playable files → stream entry, every file → download entry
  for (const [index, file] of videos.slice(0, 6).entries()) {
    const url = fileUrl(identifier, file.name);
    const quality = bestQuality(`${title} ${file.name}`, file.sizeBytes, [file]);
    const label = `${quality.join('/')} · ${humanSize(file.sizeBytes) || 'size n/a'} · ${file.name}`;
    if (index < 3 && /\.(mp4|webm|ogv|m4v)$/i.test(file.name)) {
      links.push({
        url,
        host: 'archive.org',
        label,
        kind: 'stream',
        quality,
        size: { raw: humanSize(file.sizeBytes), bytes: file.sizeBytes },
        is_direct_file: true,
        ext: (file.name.match(/\.[a-z0-9]+$/i) || [''])[0].toLowerCase(),
      });
    }
    links.push({
      url: `${url}?download=1`,
      host: 'archive.org',
      label,
      kind: 'download',
      quality,
      size: { raw: humanSize(file.sizeBytes), bytes: file.sizeBytes },
      is_direct_file: true,
      ext: (file.name.match(/\.[a-z0-9]+$/i) || [''])[0].toLowerCase(),
    });
  }
  for (const file of subs.slice(0, 4)) {
    links.push({
      url: fileUrl(identifier, file.name),
      host: 'archive.org',
      label: file.name,
      kind: 'subtitle',
      quality: [],
      size: { raw: humanSize(file.size), bytes: Number(file.size) || 0 },
      is_direct_file: true,
      ext: (file.name.match(/\.[a-z0-9]+$/i) || [''])[0].toLowerCase(),
    });
  }
  links.push({
    url: pageUrl,
    host: 'archive.org',
    label: 'archive.org details page',
    kind: 'page',
    quality: [],
    size: null,
    is_direct_file: false,
    ext: null,
  });

  const languages = extractLanguages(`${title} ${description}`).concat(
    Array.isArray(meta.language) ? meta.language.map((l) => String(l).replace(/\b\w/g, (c) => c.toUpperCase())) : [],
  );

  return {
    section: section.slug,
    section_name: section.name,
    url: pageUrl,
    slug: slugify(identifier) || identifier,
    title,
    poster: `${apiBase()}/services/img/${encodeURIComponent(identifier)}`,
    description,
    quality: bestQuality(title, biggest, videos),
    languages: [...new Set(languages.filter(Boolean))].slice(0, 6),
    episode: { season: null, episode: null },
    size: { raw: humanSize(biggest), bytes: biggest },
    year: parseYear(meta.year) ?? parseYear(doc.year),
    summary: {
      download: links.filter((l) => l.kind === 'download').length,
      stream: links.filter((l) => l.kind === 'stream').length,
      subtitle: links.filter((l) => l.kind === 'subtitle').length,
      torrent: 0,
      hosts: ['archive.org'],
    },
    has_media: true,
    source: 'archive',
    collection: section.collection || section.slug,
    section_url: sectionUrl,
    links,
    fetched_at: new Date().toISOString(),
  };
}

const sortCache = new Map();

async function searchUrl(collection, rows, page, sort, customQuery) {
  const query = customQuery || `collection:(${collection}) AND -mediatype:(collection)`;
  return (
    `${apiBase()}/advancedsearch.php?q=` +
    encodeURIComponent(query) +
    '&fl[]=identifier&fl[]=title&fl[]=year&fl[]=description&fl[]=downloads' +
    `&sort[]=${encodeURIComponent(sort)}&rows=${rows}&page=${page}&output=json`
  );
}

async function countItems(collection) {
  const res = JSON.parse(await fetchText(await searchUrl(collection, 1, 1, 'identifier desc'), { timeout: 20000 }));
  return res?.response?.numFound ?? 0;
}

/** Pick a sort field the collection actually has (addeddate > rank > identifier). */
export async function sortFor(collection) {
  if (sortCache.has(collection)) return sortCache.get(collection);
  const preferred = process.env.ARCHIVE_SORT || 'downloads desc';
  for (const field of [preferred, 'addeddate desc', 'rank desc', 'identifier desc']) {
    try {
      const res = JSON.parse(await fetchText(await searchUrl(collection, 3, 1, field), { timeout: 20000 }));
      const docs = res?.response?.docs || [];
      if (docs.length) {
        sortCache.set(collection, field);
        return field;
      }
    } catch {
      /* try the next field */
    }
  }
  sortCache.set(collection, 'identifier desc');
  return 'identifier desc';
}

/** How many movie items a collection exposes (used by /api/crawl?probe=). */
export async function probeCollection(collection) {
  const url =
    `${apiBase()}/advancedsearch.php?q=` +
    encodeURIComponent(`collection:(${collection}) AND -mediatype:(collection)`) +
    '&fl[]=identifier&rows=1&page=1&output=json';
  try {
    const json = JSON.parse(await fetchText(url, { timeout: 20000 }));
    return { collection, found: json?.response?.numFound ?? 0 };
  } catch (err) {
    return { collection, found: 0, error: err.message };
  }
}

export async function crawlSection(section, onItem, log = () => {}, ctx = {}) {
  const collection = section.collection || section.slug;
  const rows = Math.min(Number(process.env.ARCHIVE_ROWS || 50), 100);
  const sort = await sortFor(collection);
  const total = await countItems(collection).catch(() => 0);
  log(`  collection ${collection}: ${total} item(s), sort=${sort}`);
  const maxItems = Number(process.env.ARCHIVE_ITEMS_PER_RUN || 60);
  const maxPages = Math.max(1, Number(process.env.CRAWLER_MAX_PAGES || 3));
  const seen = ctx.seenUrls instanceof Set ? ctx.seenUrls : new Set();
  const sectionUrl = section.url || `${apiBase()}/details/${collection}`;
  const knownCount = ctx.knownCount ?? seen.size;
  // Big umbrella collections mostly contain sub-collections; crawl their direct
  // members first, then fall through to a collection-scoped query for the rest.
  const directFirst = knownCount < maxItems && !process.env.ARCHIVE_DEEP;
  const headers = { headers: { 'user-agent': 'MediaHubBot/1.0 (self-hosted archive crawler)' } };

  let items = 0;
  let pages = 0;
  let skipped = 0;

  const startPage = Math.max(1, Number(ctx.startPage || 1));
  for (let page = startPage; page < startPage + maxPages && items < maxItems; page++) {
    let docs = [];
    const query =
      page === 1 && directFirst ? `collection:(${collection})` : `collection:(${collection}) AND -mediatype:(collection)`;
    try {
      const json = JSON.parse(
        await fetchText(await searchUrl(collection, rows, page, sort, query), { timeout: 30000, ...headers }),
      );
      docs = json?.response?.docs || [];
    } catch (err) {
      log(`  search failed (${collection} page ${page}): ${err.message}`);
      break;
    }
    pages += 1;
    log(`  page ${page} → ${docs.length} results`);
    if (!docs.length) break;

    for (const doc of docs) {
      const identifier = doc.identifier;
      if (!identifier) continue;
      const pageUrl = `https://archive.org/details/${identifier}`;
  const assetBase = `${apiBase()}/download/${encodeURIComponent(identifier)}`;
      if (seen.has(pageUrl)) {
        skipped += 1;
        continue;
      }
      const item = await buildItem(identifier, doc, section, sectionUrl, log);
      if (!item) continue;
      await onItem(item);
      items += 1;
      if (items >= maxItems) break;
      await sleep(Number(process.env.ARCHIVE_DELAY_MS || 120));
    }
  }

  if (skipped) log(`  ${skipped} already-known item(s) skipped`);
  return { pages, items };
}
