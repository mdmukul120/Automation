// Own-library source adapter.
//
// Read this first: this source never scrapes somebody else's site. It reads a
// manifest of media files that YOU host (your VPS, your S3/R2 bucket, your NAS),
// and turns it into the same item shape as the html / archive sources:
// name, poster, download link, streaming link, quality, language, size.
//
// Why a manifest instead of a direct directory scan? A Vercel cron function has
// no access to your NAS. So `scripts/scan-library.mjs` runs where the files are
// (or on a machine with the files mounted), writes `library.json`, and that
// manifest is either committed, uploaded to a bucket, or served from any URL.
// This adapter then only needs to read the JSON:
//
//   LIBRARY_INDEX=data/library.json                  # local file
//   LIBRARY_INDEX=https://cdn.example.com/library.json   # remote (cron friendly)
//
// Manifest shape (produced by scripts/scan-library.mjs):
//
//   {
//     "generated_at": "2026-12-10T10:00:00.000Z",
//     "base_url": "https://cdn.example.com/media",
//     "sections": [{ "slug": "movies", "name": "Movies" }],
//     "items": [{
//       "section": "movies",
//       "title": "Example Movie",
//       "year": 2024,
//       "quality": ["1080p", "720p"],
//       "languages": ["Hindi", "English"],
//       "poster": "movies/Example.Movie.2024.jpg",
//       "files": [{ "path": "movies/x.mkv", "quality": "1080p", "size_bytes": 2147483648 }],
//       "stream": "movies/x/index.m3u8",
//       "subtitles": ["movies/x.en.srt"],
//       "description": "..."
//     }]
//   }
//
// Every relative path is resolved against `base_url` (or LIBRARY_BASE_URL).

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  cleanText,
  extractEpisodeInfo,
  extractLanguages,
  extractQuality,
  hostOf,
  slugify,
} from '../classify.mjs';

export const VIDEO_EXT = ['.mkv', '.mp4', '.m4v', '.avi', '.mov', '.webm', '.ts', '.m2ts', '.flv', '.wmv', '.mpg', '.mpeg'];
export const HLS_EXT = ['.m3u8', '.mpd'];
export const SUBS_EXT = ['.srt', '.vtt', '.ass', '.sub', '.ssa'];
export const POSTER_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.avif'];
/** mp4/webm/m4v play progressively in a browser; mkv/avi usually do not. */
const PROGRESSIVE_EXT = ['.mp4', '.webm', '.m4v', '.mov'];

const TAG_TOKENS = new Set([
  '480p', '540p', '576p', '720p', '1080p', '1440p', '2160p', '4k', '2k', 'uhd', 'hd', 'sd', 'fhd', 'fullhd',
  'hdr', 'hdr10', 'dv', 'dolby', 'vision', 'atmos', '10bit', '8bit', '10-bit', '8-bit', 'remux', 'proper', 'repack',
  'web', 'webdl', 'web-dl', 'webrip', 'web-rip', 'bluray', 'blu-ray', 'brrip', 'bdrip', 'hdrip', 'dvdrip', 'dvd',
  'hdtc', 'hdcam', 'cam', 'camrip', 'hq', 'hc', 'predvd', 'pre-dvd', 'tc', 'hdtv', 'pdtv', 'sdtv',
  'x264', 'x265', 'h264', 'h265', 'hevc', 'avc', 'xvid', 'divx', 'av1', 'aac', 'ac3', 'eac3', 'dts', 'ddp', 'dd',
  'dd5', '1', '2', '0', '5', 'truehd', 'flac', 'mp3', 'opus',
  'esub', 'esubs', 'sub', 'subs', 'subtitle', 'subtitles', 'dual', 'audio', 'multi', 'dual-audio', 'multi-audio',
  'hindi', 'english', 'tamil', 'telugu', 'malayalam', 'kannada', 'bengali', 'bangla', 'marathi', 'punjabi',
  'urdu', 'japanese', 'korean', 'chinese', 'turkish', 'spanish', 'french', 'german', 'russian', 'arabic',
  'org', 'dubbed', 'dub', 'untouched', 'nf', 'amzn', 'dsnp', 'hmax', 'atvp', 'pcok', 'hulu', 'itunes', 'zee5',
  'sonyliv', 'hotstar', 'jiocinema', 'yts', 'yify', 'rarbg', 'psa', 'galaxyrg', 'evo', 'ntb', 'tgx', 'sm765',
]);

function extOfPath(p) {
  const s = String(p || '');
  const clean = s.split(/[?#]/)[0];
  const dot = clean.lastIndexOf('.');
  if (dot === -1) return '';
  return clean.slice(dot).toLowerCase();
}

function stemOf(p) {
  const base = String(p || '').split('/').pop() || '';
  const ext = extOfPath(base);
  return ext ? base.slice(0, -ext.length) : base;
}

/** "Example.Movie.2024.1080p.WEB-DL.x264-GROUP" → "Example Movie" */
export function titleFromFilename(name, fallback = '') {
  let s = String(name || '');
  s = stemOf(s) || s;
  s = s.replace(/[\[\]{}()]/g, ' ');
  s = s.replace(/[._]+/g, ' ');
  s = s.replace(/\s*-\s*[A-Za-z0-9]{2,15}$/, (m) => (/[\s]/.test(m) ? ' ' : '')); // release group suffix
  const tokens = s.split(/\s+/).filter(Boolean);
  const kept = [];
  for (const raw of tokens) {
    const t = raw.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
    if (!t) continue;
    if (TAG_TOKENS.has(t)) {
      // keep a number that looks like a year or a title word
      continue;
    }
    if (/^(x|h)26[45]$/.test(t)) continue;
    if (/^(s\d{1,2})(e\d{1,3})?$/i.test(t)) continue; // S01, S01E02
    if (/^e\d{1,3}$/i.test(t)) continue;
    if (/^\d{3,4}p$/.test(t)) continue;
    kept.push(raw);
  }
  let title = cleanText(kept.join(' '));
  title = title.replace(/\s*-\s*$/, '').replace(/^\s*-\s*/, '');
  // drop a trailing year that we surface separately
  title = title.replace(/\s+(19|20)\d{2}\s*$/, '');
  return cleanText(title) || cleanText(fallback) || 'Untitled';
}

const RESOLUTION_RE = /^(2160p|1440p|1080p|720p|576p|540p|480p|360p|4k|2k|uhd|hdr10\+?|hdr|dv)$/i;

/** First *resolution* token of a filename ("1080p"), ignoring codec/source tags. */
export function resolutionFrom(text) {
  return extractQuality(text).find((q) => RESOLUTION_RE.test(q)) || '';
}

export function yearFromFilename(name) {
  const m = String(name || '').match(/\b(19\d{2}|20\d{2})\b/);
  return m ? Number(m[1]) : null;
}

export function humanBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return null;
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = n;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

export function indexLocation() {
  return cleanText(process.env.LIBRARY_INDEX || process.env.LIBRARY_INDEX_URL || 'data/library.json');
}

export function baseUrlOf(manifest) {
  return cleanText(process.env.LIBRARY_BASE_URL || manifest?.base_url || '').replace(/\/+$/, '');
}

let cache = null;

export function clearLibraryCache() {
  cache = null;
}

async function readManifestText(location) {
  if (/^https?:\/\//i.test(location)) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), Number(process.env.CRAWLER_TIMEOUT_MS || 20000));
    try {
      const res = await fetch(location, {
        signal: ac.signal,
        headers: { 'user-agent': 'MediaHubBot/1.0 (own media library)', accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`manifest HTTP ${res.status}`);
      return await res.text();
    } finally {
      clearTimeout(timer);
    }
  }
  const full = path.isAbsolute(location) ? location : path.join(process.cwd(), location);
  return fs.readFile(full, 'utf8');
}

export async function loadManifest({ fresh = false } = {}) {
  if (cache && !fresh) return cache;
  const location = indexLocation();
  const text = await readManifestText(location);
  let json;
  try {
    json = JSON.parse(text);
  } catch (err) {
    throw new Error(`library manifest is not valid JSON (${location}): ${err.message}`);
  }
  const items = Array.isArray(json.items) ? json.items : Array.isArray(json) ? json : [];
  cache = { ...json, items, __location: location };
  return cache;
}

function sectionSlugOf(raw) {
  const name = cleanText(raw || 'library');
  return slugify(name) || 'library';
}

export async function discoverSections() {
  const manifest = await loadManifest({ fresh: true });
  const base = baseUrlOf(manifest);
  const seen = new Map();

  for (const s of manifest.sections || []) {
    const slug = sectionSlugOf(s.slug || s.name);
    seen.set(slug, { slug, name: cleanText(s.name || s.slug) || slug, url: base ? `${base}` : 'library://' });
  }
  for (const item of manifest.items || []) {
    const slug = sectionSlugOf(item.section || item.folder);
    if (!seen.has(slug)) {
      seen.set(slug, {
        slug,
        name: cleanText(item.section || item.folder) || slug,
        url: base || 'library://',
      });
    }
  }
  return [...seen.values()];
}

function resolveUrl(p, base) {
  const raw = cleanText(p);
  if (!raw) return '';
  try {
    if (/^(https?:)?\/\//i.test(raw)) return new URL(raw, 'https:').href;
    if (!base) return '';
    // a manifest path is always relative to base_url, so drop any leading slash
    return new URL(raw.replace(/^\/+/, ''), `${base}/`).href;
  } catch {
    return '';
  }
}

function linkFor(url, kind, label, extra = {}) {
  const ext = extOfPath(url);
  return {
    url,
    host: hostOf(url) || 'local',
    label: cleanText(label).slice(0, 300) || url,
    kind,
    quality: extra.quality ? [extra.quality] : null,
    size: extra.size_bytes ? { raw: humanBytes(extra.size_bytes), bytes: Number(extra.size_bytes) } : null,
    is_direct_file: true,
    ext: ext || null,
  };
}

/** Turn one manifest entry into the item shape the store/API understands. */
export function buildItem(entry, sectionRef, base) {
  const ref = sectionRef && typeof sectionRef === 'object' ? sectionRef : { slug: sectionRef };
  const section = sectionSlugOf(entry.section || entry.folder || ref.slug);
  const sectionName = cleanText(ref.name || entry.section_name || entry.section || entry.folder) || section;
  const rawFiles = [];
  if (entry.path) rawFiles.push({ path: entry.path, quality: entry.quality_file || null, size_bytes: entry.size_bytes });
  for (const f of entry.files || []) rawFiles.push(typeof f === 'string' ? { path: f } : f);

  const firstPath = rawFiles[0]?.path || entry.stream || entry.poster || '';
  const title = cleanText(entry.title) || titleFromFilename(firstPath, 'Untitled');
  const originalName = rawFiles.map((f) => stemOf(f.path)).join(' ') || title;
  const year = Number.isFinite(Number(entry.year)) && Number(entry.year) > 1800 ? Number(entry.year) : yearFromFilename(originalName);
  const epInfo = extractEpisodeInfo(originalName);

  const quality = new Set(Array.isArray(entry.quality) ? entry.quality : entry.quality ? [entry.quality] : []);
  for (const q of extractQuality(originalName)) if (RESOLUTION_RE.test(q)) quality.add(q);
  for (const f of rawFiles) { const r = resolutionFrom(f.path || ''); if (r) quality.add(r); }

  const languages = new Set(Array.isArray(entry.languages) ? entry.languages : entry.languages ? [entry.languages] : []);
  for (const l of extractLanguages(originalName)) languages.add(l);

  const links = [];
  const progressive = String(process.env.LIBRARY_PROGRESSIVE_STREAM || 'true') !== 'false';

  for (const file of rawFiles) {
    const url = resolveUrl(file.path, base);
    if (!url) continue;
    const ext = extOfPath(url);
    const fileQuality = cleanText(file.quality) || resolutionFrom(file.path || '');
    const label = [title, fileQuality, humanBytes(file.size_bytes)].filter(Boolean).join(' · ');
    if (HLS_EXT.includes(ext)) {
      links.push(linkFor(url, 'stream', `Stream · ${fileQuality || 'HLS'}`, { quality: fileQuality, size_bytes: file.size_bytes }));
      continue;
    }
    if (SUBS_EXT.includes(ext)) {
      links.push(linkFor(url, 'subtitle', label));
      continue;
    }
    links.push(linkFor(url, 'download', label, { quality: fileQuality, size_bytes: file.size_bytes }));
    if (progressive && PROGRESSIVE_EXT.includes(ext)) {
      links.push(linkFor(url, 'stream', `Play · ${fileQuality || ext.slice(1)}`, { quality: fileQuality, size_bytes: file.size_bytes }));
    }
  }

  const stream = resolveUrl(entry.stream, base);
  if (stream) links.push(linkFor(stream, 'stream', 'HLS stream'));

  for (const sub of entry.subtitles || []) {
    const url = resolveUrl(typeof sub === 'string' ? sub : sub?.path, base);
    if (!url) continue;
    const lang = typeof sub === 'object' ? cleanText(sub.language) : '';
    links.push(linkFor(url, 'subtitle', lang ? `${lang} subtitle` : `Subtitle · ${stemOf(url).split('.').pop()}`));
  }

  const poster = resolveUrl(entry.poster, base);
  if (poster) links.push(linkFor(poster, 'image', 'Poster'));

  const sizeBytes =
    rawFiles.reduce((n, f) => n + (Number(f.size_bytes) > 0 ? Number(f.size_bytes) : 0), 0) || null;

  const has_media = links.some((l) => ['download', 'stream', 'embed', 'torrent'].includes(l.kind));
  const itemUrl = resolveUrl(rawFiles[0]?.path, base) || `library://${section}/${slugify(title)}`;

  return {
    section,
    source: 'library',
    section_name: sectionName,
    url: itemUrl,
    title,
    poster: poster || '',
    description: cleanText(entry.description || ''),
    quality: [...quality],
    languages: [...languages],
    season: Number.isFinite(Number(entry.season)) ? Number(entry.season) : epInfo.season,
    episode: Number.isFinite(Number(entry.episode)) ? Number(entry.episode) : epInfo.episode,
    year: year || null,
    size: {
      raw: humanBytes(sizeBytes) || cleanText(entry.size_raw) || null,
      bytes: sizeBytes,
    },
    links,
    has_media,
    slug: slugify(title),
  };
}

export async function crawlSection(section, onItem, log = () => {}) {
  const manifest = await loadManifest();
  const base = baseUrlOf(manifest);
  if (!base) {
    log('  ! manifest has no base_url and LIBRARY_BASE_URL is unset — items get no media links');
  }
  const entries = (manifest.items || []).filter((item) => sectionSlugOf(item.section || item.folder) === section.slug);
  log(`  library manifest ${manifest.__location}: ${entries.length} item(s) for "${section.slug}"`);

  let count = 0;
  for (const entry of entries) {
    const item = buildItem(entry, { slug: section.slug, name: section.name }, base);
    if (!item.links.length && !base) {
      // still deliver the item so the catalogue lists it, just without links
      item.description = [item.description, 'local file only (no public base URL)'].filter(Boolean).join(' — ');
    }
    await onItem(item);
    count += 1;
  }
  return { pages: 1, items: count };
}
