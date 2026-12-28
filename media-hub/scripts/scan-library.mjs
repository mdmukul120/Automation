#!/usr/bin/env node
// Build a library manifest from a folder tree of media YOU host.
//
//   node scripts/scan-library.mjs --root /mnt/media --base-url https://cdn.example.com/media
//   node scripts/scan-library.mjs --root ./demo --out library.json --flat --section-name "My Movies"
//
// The manifest is the only thing the crawler needs, so this can run on the NAS
// (or any machine that can see the files) while Vercel/Actions only read
// library.json. Nothing here touches the network or anybody else's site.
//
// Folder layout it understands (all optional, it is forgiving):
//
//   <root>/Movies/Example.Movie.2024.1080p.mkv
//   <root>/Movies/Example.Movie.2024.1080p.jpg          ← poster, same name
//   <root>/Movies/Example.Movie.2024.720p.mkv           ← same title = one item, 2 downloads
//   <root>/Movies/Example.Movie.2024.en.srt             ← subtitle
//   <root>/Movies/Example.Movie.2024/index.m3u8         ← HLS stream (optional)
//   <root>/Movies/poster.jpg                            ← section-wide fallback poster
//   <root>/Series/Show.Name/Season 1/S01E02.1080p.mkv   ← season/episode parsed
//
// Output: { generated_at, base_url, root, sections: [...], items: [...] }

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  HLS_EXT,
  POSTER_EXT,
  SUBS_EXT,
  VIDEO_EXT,
  humanBytes,
  resolutionFrom,
  titleFromFilename,
  yearFromFilename,
} from '../lib/sources/library.mjs';
import { cleanText, extractEpisodeInfo, extractLanguages, extractQuality, slugify } from '../lib/classify.mjs';

const args = process.argv.slice(2);
const flag = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return def;
  const next = args[i + 1];
  return next && !next.startsWith('--') ? next : true;
};
const has = (name) => args.includes(`--${name}`);

const root = path.resolve(String(flag('root', process.env.LIBRARY_ROOT || '.')));
const out = path.resolve(String(flag('out', process.env.LIBRARY_INDEX || 'library.json')));
const baseUrl = cleanText(String(flag('base-url', process.env.LIBRARY_BASE_URL || ''))).replace(/\/+$/, '');
const flat = has('flat');
const flatName = cleanText(String(flag('section-name', process.env.LIBRARY_SECTION_NAME || path.basename(root))));
const maxItems = Number(flag('max-items', process.env.LIBRARY_MAX_ITEMS || 0)) || 0;

const SKIP_DIRS = new Set([
  '@eaDir', '.git', '.svn', '#recycle', '$RECYCLE.BIN', 'System Volume Information', 'lost+found',
  '.Trash', '.Trashes', 'node_modules', '.DS_Store', 'temp', 'tmp', 'incomplete', 'downloads',
]);

const byExt = (list) => (name) => list.includes(path.extname(name).toLowerCase());
const isVideo = byExt(VIDEO_EXT);
const isPoster = byExt(POSTER_EXT);
const isSubs = byExt(SUBS_EXT);
const isHls = byExt(HLS_EXT);

function relOf(full) {
  return path.relative(root, full).split(path.sep).join('/');
}

function prettyName(dir) {
  return cleanText(
    dir
      .replace(/[._]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase()),
  );
}

function topSection(relPath) {
  const parts = relPath.split('/');
  if (flat || parts.length === 1) return flat ? flatName : prettyName(parts[0].replace(path.extname(parts[0]), ''));
  return prettyName(parts[0]);
}

async function walk(dir, acc) {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (err) {
    console.warn(`  ! cannot read ${dir}: ${err.message}`);
    return acc;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
    if (entry.isDirectory()) {
      await walk(full, acc);
    } else if (entry.isFile()) {
      const stat = await fs.stat(full).catch(() => null);
      acc.push({ full, name: entry.name, dir, size: stat?.size || 0 });
    }
  }
  return acc;
}

/**
 * Poster lookup: exact filename match first, then a shared title prefix, then a
 * generic poster.jpg. Every level is tried in the item's own folder and then in
 * up to two parent folders (so Season 3 can use the show poster one level up).
 */
function pickPoster(videoNames, dirLevels) {
  const stems = videoNames.map((n) => n.replace(path.extname(n), '').toLowerCase());
  for (const siblings of dirLevels) {
    for (const s of stems) {
      const exact = siblings.find((f) => isPoster(f.name) && f.name.toLowerCase().replace(path.extname(f.name), '') === s);
      if (exact) return exact.full;
    }
  }
  for (const siblings of dirLevels) {
    for (const s of stems) {
      const loose = siblings.find((f) => {
        if (!isPoster(f.name)) return false;
        const p = f.name.toLowerCase().replace(path.extname(f.name), '');
        return p.length > 3 && (s.startsWith(p) || p.startsWith(s));
      });
      if (loose) return loose.full;
    }
  }
  for (const siblings of dirLevels) {
    const generic = siblings.find(
      (f) => isPoster(f.name) && /^(poster|folder|cover|movie|fanart|banner)$/i.test(f.name.replace(path.extname(f.name), '')),
    );
    if (generic) return generic.full;
  }
  return null;
}

/** Subtitles belong to a title when "Tandob.2026.en.srt" shares the "tandob" key. */
function pickSubtitles(titleKey, dirLevels) {
  if (!titleKey) return [];
  const out = [];
  for (const siblings of dirLevels) {
    for (const f of siblings) {
      if (!isSubs(f.name)) continue;
      const key = slugify(f.name.replace(path.extname(f.name), ''));
      if (key === titleKey || key.startsWith(`${titleKey}-`)) out.push(f.full);
    }
  }
  return [...new Set(out)];
}

/**
 * HLS playlist for an item: a sibling index.m3u8 first, then a playlist whose
 * path mentions the title (e.g. "Hollywood/Example Film 2023 1080p/index.m3u8").
 */
function pickHls(videoNames, titleKey, siblings, allFiles) {
  const stems = videoNames.map((n) => n.replace(path.extname(n), '').toLowerCase());
  for (const f of siblings) {
    if (!isHls(f.name)) continue;
    const p = f.name.toLowerCase().replace(path.extname(f.name), '');
    if (stems.includes(p) || ['index', 'master', 'playlist', 'stream'].includes(p)) return f.full;
  }
  if (!titleKey) return null;
  for (const f of allFiles) {
    if (!isHls(f.name)) continue;
    const key = relOf(f.full).toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (key.includes(titleKey)) return f.full;
  }
  return null;
}

/** "…/Show Name/Season 3/S03E07.mkv" → series is "Show Name", not "Season 3". */
function seriesNameFromDir(dir) {
  const base = path.basename(dir);
  if (/^(season|s)[\s._-]*\d+$/i.test(base)) return prettyName(path.basename(path.dirname(dir)));
  return prettyName(base);
}

function episodeTitle(stem, dir) {
  const ep = /^s(\d{1,2})[\s._-]?e(\d{1,3})/i.exec(stem);
  if (ep || /^(episode|ep)[\s._-]?\d+/i.test(stem)) {
    return {
      title: seriesNameFromDir(dir) || 'Untitled',
      season: ep ? Number(ep[1]) : null,
      episode: ep ? Number(ep[2]) : Number((/(\d{1,4})/.exec(stem) || [])[1]) || null,
    };
  }
  return null;
}

async function main() {
  const started = Date.now();
  console.log(`[scan] root=${root}`);
  console.log(`[scan] base=${baseUrl || '(none — manifest will hold relative paths only)'}`);

  const files = await walk(root, []);
  const videos = files.filter((f) => isVideo(f.name));
  console.log(`[scan] ${files.length} file(s), ${videos.length} video(s)`);

  if (!videos.length) {
    console.warn('[scan] no video files found — writing an empty manifest');
  }

  // group videos that share directory + cleaned title (different qualities of one film)
  const groups = new Map();
  for (const f of videos) {
    const stem = f.name.replace(path.extname(f.name), '');
    const ep = episodeTitle(stem, f.dir);
    const title = ep ? ep.title : titleFromFilename(f.name);
    // a series keeps one item per episode, a film merges its qualities
    const epKey = ep && ep.season != null && ep.episode != null ? `s${ep.season}e${ep.episode}` : '';
    const key = `${f.dir}|${slugify(title)}|${epKey}`;
    if (!groups.has(key)) groups.set(key, { dir: f.dir, title, ep, videos: [] });
    groups.get(key).videos.push(f);
  }

  const filesByDir = new Map();
  for (const f of files) {
    if (!filesByDir.has(f.dir)) filesByDir.set(f.dir, []);
    filesByDir.get(f.dir).push(f);
  }

  const sections = new Map();
  const items = [];
  let truncated = 0;

  for (const group of [...groups.values()].sort((a, b) => relOf(a.dir).localeCompare(relOf(b.dir)))) {
    if (maxItems && items.length >= maxItems) {
      truncated += 1;
      continue;
    }
    const dirLevels = [group.dir, path.dirname(group.dir), path.dirname(path.dirname(group.dir))]
      .filter((d, i, arr) => d && d !== root && arr.indexOf(d) === i)
      .map((d) => filesByDir.get(d) || []);
    const siblings = dirLevels[0] || [];
    const names = group.videos.map((v) => v.name);
    const first = group.videos[0];
    const relFirst = relOf(first.full);
    const sectionName = topSection(relFirst);
    const sectionSlug = slugify(sectionName) || 'library';
    if (!sections.has(sectionSlug)) sections.set(sectionSlug, { slug: sectionSlug, name: sectionName });

    const titleKey = slugify(group.title);
    const posterFull = pickPoster(names, dirLevels);
    const subsFull = pickSubtitles(titleKey, dirLevels);
    const hlsFull = pickHls(names, titleKey, siblings, files);

    const allText = `${relFirst} ${group.title}`;
    const quality = new Set();
    for (const v of group.videos) {
      const r = resolutionFrom(v.name);
      if (r) quality.add(r);
    }

    const totalBytes = group.videos.reduce((n, v) => n + (v.size || 0), 0);
    const epInfo = group.ep ? { season: group.ep.season, episode: group.ep.episode } : extractEpisodeInfo(names.join(' '));

    // series: one card per episode, labelled the way such catalogues do
    const displayTitle =
      group.ep && group.ep.season != null && group.ep.episode != null
        ? `${group.title} S${String(group.ep.season).padStart(2, '0')}E${String(group.ep.episode).padStart(2, '0')}`
        : group.title;

    const entry = {
      section: sectionSlug,
      title: displayTitle,
      year: yearFromFilename(names.join(' ')),
      quality: [...quality],
      languages: extractLanguages(allText),
      season: epInfo.season ?? null,
      episode: epInfo.episode ?? null,
      poster: posterFull ? relOf(posterFull) : null,
      files: group.videos
        .sort((a, b) => String(b.size).localeCompare(String(a.size)))
        .map((v) => ({
          path: relOf(v.full),
          quality: resolutionFrom(v.name) || null,
          size_bytes: v.size || 0,
        })),
      subtitles: subsFull.map(relOf),
      stream: hlsFull ? relOf(hlsFull) : null,
      size_raw: humanBytes(totalBytes),
    };
    if (!baseUrl) {
      // keep paths relative but explicit so a later run can add a base URL
      entry.local = true;
    }
    items.push(entry);
  }

  items.sort((a, b) => `${a.section}${a.title}`.localeCompare(`${b.section}${b.title}`));

  const manifest = {
    generated_at: new Date().toISOString(),
    generator: 'media-hub/scripts/scan-library.mjs',
    root,
    base_url: baseUrl || null,
    sections: [...sections.values()].sort((a, b) => a.name.localeCompare(b.name)),
    counts: {
      sections: sections.size,
      items: items.length,
      files: items.reduce((n, i) => n + i.files.length, 0),
      with_poster: items.filter((i) => i.poster).length,
      with_stream: items.filter((i) => i.stream).length,
      skipped: truncated,
    },
    items,
  };

  await fs.mkdir(path.dirname(out), { recursive: true });
  await fs.writeFile(out, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  const c = manifest.counts;
  console.log(
    `[scan] wrote ${out}\n[scan] ${c.items} item(s) in ${c.sections} section(s) · ${c.files} file(s) · ` +
      `${c.with_poster} poster(s) · ${c.with_stream} HLS stream(s)` +
      (c.skipped ? ` · ${c.skipped} group(s) skipped by --max-items` : ''),
  );
  console.log(`[scan] finished in ${((Date.now() - started) / 1000).toFixed(2)}s`);
  if (!baseUrl) {
    console.log('[scan] tip: add --base-url https://your-cdn/media so download/stream links are absolute');
  }
}

main().catch((err) => {
  console.error('[scan] fatal:', err);
  process.exit(1);
});
