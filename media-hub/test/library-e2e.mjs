#!/usr/bin/env node
// Offline end-to-end test for the `library` source (your own media files).
//
//   1. build a small fake library on disk (mkv/mp4 + poster + subtitles)
//   2. run scripts/scan-library.mjs  → library.json manifest
//   3. run scripts/crawl.mjs SOURCE=library → JSON store
//   4. assert names / posters / download / stream / subtitle links and merge rules
//
// No network, no Next build: the API layer is source agnostic and covered by
// test/e2e.mjs.
//
//   node test/library-e2e.mjs

import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.join(os.tmpdir(), `mediahub-library-${Date.now()}`);
const DATA_DIR = path.join(ROOT, '.data');
const MANIFEST = path.join(ROOT, 'library.json');
const BASE = 'https://cdn.example.test/media';

let failures = 0;
const check = (label, cond, extra = '') => {
  if (cond) console.log(`  ✔ ${label}`);
  else {
    failures += 1;
    console.log(`  ✘ ${label}${extra ? ` ${extra}` : ''}`);
  }
};

function run(cmd, args, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd: path.resolve(import.meta.dirname, '..'),
      env: { ...process.env, ...env },
    });
    let out = '';
    child.stdout.on('data', (d) => (out += d.toString()));
    child.stderr.on('data', (d) => (out += d.toString()));
    child.on('exit', (code) => resolve({ code, out }));
  });
}

const scan = (extra = []) =>
  run('node', ['scripts/scan-library.mjs', '--root', ROOT, '--out', MANIFEST, '--base-url', BASE, ...extra]);

const crawl = () =>
  run('node', ['scripts/crawl.mjs'], {
    SOURCE: 'library',
    LIBRARY_INDEX: MANIFEST,
    LIBRARY_BASE_URL: '',
    MEDIA_DATA_DIR: DATA_DIR,
    SUPABASE_URL: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
  });

async function write(rel, bytes = 2048) {
  const full = path.join(ROOT, rel);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, Buffer.alloc(bytes, 7));
}

async function readItems(slug) {
  const file = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'items', `${slug}.json`), 'utf8'));
  return file.items;
}

async function main() {
  console.log('\n1. fake library on disk');
  await write('Bangla Movies/Tandob.2026.1080p.WEB-DL.Hindi.Bangla.x265-GROUP.mkv', 4096);
  await write('Bangla Movies/Tandob.2026.720p.WEB-DL.Hindi.Bangla.mkv', 2048);
  await write('Bangla Movies/Tandob.2026.jpg', 512);
  await write('Bangla Movies/Tandob.2026.en.srt', 128);
  await write('Bangla Movies/Tandob.2026.bn.srt', 128);
  await write('Hollywood/Example Film 2023 1080p WEB-DL.mp4', 8192);
  await write('Hollywood/Example Film 2023 1080p.jpg', 512);
  await write('Hollywood/Example Film 2023 1080p/index.m3u8', 256);
  await write('Series/Inspector Nalinikanta/Season 3/S03E07.1080p.mkv', 4096);
  await write('Series/Inspector Nalinikanta/Season 3/S03E08.1080p.mkv', 4096);
  await write('Series/Inspector Nalinikanta/poster.jpg', 512);
  await write('Series/Inspector Nalinikanta/Season 3/S03E07.en.srt', 128);
  check('fixture written', true);

  console.log('\n2. scan → manifest');
  const scanned = await scan();
  check('scan exits 0', scanned.code === 0, scanned.out.slice(-400));
  const manifest = JSON.parse(await fs.readFile(MANIFEST, 'utf8'));
  check('3 sections detected', manifest.sections.length === 3, JSON.stringify(manifest.sections.map((s) => s.slug)));
  check('4 items (2 qualities merged, 2 episodes split)', manifest.items.length === 4, `${manifest.items.length}`);
  check('every item has a file', manifest.items.every((i) => i.files.length >= 1));

  const tandob = manifest.items.find((i) => i.section === 'bangla-movies');
  check('title cleaned from filename', tandob?.title === 'Tandob', tandob?.title);
  check('year split out', tandob?.year === 2026, String(tandob?.year));
  check('two qualities in one item', tandob?.files.length === 2, `${tandob?.files.length}`);
  check('resolutions only', JSON.stringify(tandob?.quality) === JSON.stringify(['1080p', '720p']), JSON.stringify(tandob?.quality));
  check('languages detected', tandob?.languages.includes('Bengali') && tandob.languages.includes('Hindi'), JSON.stringify(tandob?.languages));
  check('poster matched', tandob?.poster === 'Bangla Movies/Tandob.2026.jpg', tandob?.poster);
  check('both subtitles matched', tandob?.subtitles.length === 2, `${tandob?.subtitles.length}`);

  const series = manifest.items.find((i) => i.section === 'series');
  check('series title from folder', series?.title.startsWith('Inspector Nalinikanta'), series?.title);
  check('episode label appended', /S03E0[78]$/.test(series?.title || ''), series?.title);
  check('season/episode parsed', series?.season === 3 && series?.episode === 7, `${series?.season}/${series?.episode}`);
  check('parent folder poster reused', Boolean(series?.poster));

  const film = manifest.items.find((i) => i.section === 'hollywood');
  check('HLS playlist attached', Boolean(film?.stream), film?.stream);

  console.log('\n3. crawl → store');
  const crawled = await crawl();
  check('crawl exits 0', crawled.code === 0, crawled.out.slice(-400));
  const index = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'index.json'), 'utf8'));
  check('3 sections in index', index.sections.length === 3, `${index.sections.length}`);
  check('4 items in index', index.totals.items === 4, `${index.totals.items}`);
  check('each episode is its own item', (await readItems('series')).length === 2, `${(await readItems('series')).length}`);
  check('section names readable', index.sections.some((s) => s.name === 'Bangla Movies'));

  const items = await readItems('bangla-movies');
  const first = items[0];
  const kinds = new Set(first.links.map((l) => l.kind));
  check('download links classified', first.links.filter((l) => l.kind === 'download').length === 2);
  check('subtitle links classified', first.links.filter((l) => l.kind === 'subtitle').length === 2);
  check('poster link present', kinds.has('image'));
  check('has_media true', first.has_media === true);
  check('absolute download url', first.links.some((l) => l.kind === 'download' && l.url.startsWith(`${BASE}/`)));
  check('poster absolute + encoded', first.poster.startsWith(`${BASE}/Bangla%20Movies/`), first.poster);
  check('size carried over', first.size_bytes === 6144, `${first.size_bytes}`);

  const hollywood = (await readItems('hollywood'))[0];
  check('mp4 exposed as stream too', hollywood.links.some((l) => l.kind === 'stream' && l.ext === '.mp4'));
  check('m3u8 exposed as stream', hollywood.links.some((l) => l.kind === 'stream' && l.ext === '.m3u8'));

  console.log('\n4. incremental crawl adds without losing');
  const before = first.first_seen;
  const beforeCount = index.totals.items;
  await write('Bangla Movies/New.Film.2025.1080p.mkv', 1024);
  await scan();
  await crawl();
  const index2 = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'index.json'), 'utf8'));
  check('new item appended', index2.totals.items === beforeCount + 1, `${index2.totals.items}`);
  const after = (await readItems('bangla-movies')).find((i) => i.title === 'Tandob');
  check('first_seen preserved', after?.first_seen === before, `${after?.first_seen}`);
  check('no duplicate ids', new Set((await readItems('bangla-movies')).map((i) => i.id)).size ===
    (await readItems('bangla-movies')).length);

  console.log('\n5. a file that disappears is not silently dropped');
  await fs.rm(path.join(ROOT, 'Bangla Movies/New.Film.2025.1080p.mkv'));
  await scan();
  await crawl();
  const index3 = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'index.json'), 'utf8'));
  check('catalogue keeps the old row', index3.totals.items === index2.totals.items, `${index3.totals.items}`);

  const leftovers = await fs.stat(ROOT).then(() => true).catch(() => false);
  if (leftovers) console.log(`\n(fixture kept for inspection: ${ROOT})`);

  console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
