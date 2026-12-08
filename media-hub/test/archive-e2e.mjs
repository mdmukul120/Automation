#!/usr/bin/env node
// Offline end-to-end test for the Internet Archive adapter.
// The fixture server emulates advancedsearch.php + metadata/<id>, so no network.

import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const PORT = 4700 + Math.floor(Math.random() * 200);
const DATA_DIR = path.join(os.tmpdir(), `mediahub-ia-${Date.now()}`);
const base = `http://127.0.0.1:${PORT}`;

let failures = 0;
const check = (label, cond, extra = '') => {
  if (cond) console.log(`  ✔ ${label}`);
  else {
    failures += 1;
    console.log(`  ✘ ${label} ${extra}`);
  }
};

const env = {
  SOURCE: 'archive',
  ARCHIVE_BASE: base,
  IA_COLLECTIONS: 'feature_films',
  ARCHIVE_ROWS: '10',
  ARCHIVE_ITEMS_PER_RUN: '10',
  CRAWLER_MAX_PAGES: '2',
  MEDIA_DATA_DIR: DATA_DIR,
  SUPABASE_URL: '',
  SUPABASE_SERVICE_ROLE_KEY: '',
};

function runFixture() {
  return new Promise((resolve, reject) => {
    const child = spawn('node', ['test/fixture-server.mjs'], {
      cwd: path.resolve(import.meta.dirname, '..'),
      env: { ...process.env, FIXTURE_PORT: String(PORT) },
    });
    let out = '';
    child.stdout.on('data', (d) => {
      out += d.toString();
      if (out.includes('fixture site on')) resolve(child);
    });
    child.stderr.on('data', (d) => (out += d.toString()));
    child.on('exit', (c) => reject(new Error(`fixture exited ${c}\n${out}`)));
  });
}

function runCrawl() {
  return new Promise((resolve) => {
    const child = spawn('node', ['scripts/crawl.mjs'], {
      cwd: path.resolve(import.meta.dirname, '..'),
      env: { ...process.env, ...env },
    });
    let out = '';
    child.stdout.on('data', (d) => (out += d.toString()));
    child.stderr.on('data', (d) => (out += d.toString()));
    child.on('exit', (code) => resolve({ code, out }));
  });
}

async function main() {
  console.log('\n1. fixture archive');
  const fixture = await runFixture();
  check('fixture listening', true);

  console.log('\n2. archive crawl');
  const crawl = await runCrawl();
  check('crawl finished', crawl.out.includes('[crawl] finished'), crawl.out.slice(-800));

  const index = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'index.json'), 'utf8'));
  check('one collection became a section', index.sections.length === 1, JSON.stringify(index.sections.map((s) => s.slug)));
  check('section is tagged as archive', index.sections[0]?.source === 'archive');
  check('section name is friendly', /Public Domain Movies/i.test(index.sections[0]?.name || ''), index.sections[0]?.name);

  const file = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'items', `${index.sections[0].slug}.json`), 'utf8'));
  const items = file.items || [];
  check('three items indexed', items.length === 3, `${items.length}`);

  const night = items.find((i) => i.title.includes('Night of the Living Dead'));
  check(
    'poster from archive thumbnail',
    night?.poster === `${base}/services/img/night-of-the-living-dead`,
    night?.poster,
  );
  check('large file chosen as main', night?.size_raw === '857.8 MB' || night?.size_bytes === 900000000, night?.size_raw);
  const kinds = new Set((night?.links || []).map((l) => l.kind));
  check('stream link present', kinds.has('stream'), [...kinds].join(','));
  check('download link present', kinds.has('download'), [...kinds].join(','));
  check('subtitle link present', kinds.has('subtitle'), [...kinds].join(','));
  check(
    'download urls carry ?download=1',
    (night?.links || []).filter((l) => l.kind === 'download').every((l) => l.url.endsWith('?download=1')),
  );
  check('year captured', Number(night?.year) === 1968, night?.year);
  check('quality inferred', (night?.quality || []).length > 0, JSON.stringify(night?.quality));

  console.log('\n3. second run is idempotent');
  const second = await runCrawl();
  check('crawl finished again', second.out.includes('[crawl] finished'));
  const index2 = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'index.json'), 'utf8'));
  check('still three items (nothing duplicated)', index2.totals.items === 3, `${index2.totals.items}`);

  fixture.kill('SIGKILL');
  await fs.rm(DATA_DIR, { recursive: true, force: true });
  console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
