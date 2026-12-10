#!/usr/bin/env node
// End-to-end test without internet access:
//   1. boot the fixture site
//   2. crawl it into a temporary JSON store
//   3. assert the store contents (sections, items, link kinds, nothing lost)
//   4. boot the Next app against that store and check every API endpoint
//
//   node test/e2e.mjs

import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const PORT = 4500 + Math.floor(Math.random() * 300);
const APP_PORT = 3200 + Math.floor(Math.random() * 300);
const DATA_DIR = path.join(os.tmpdir(), `mediahub-e2e-${Date.now()}`);

const base = `http://127.0.0.1:${PORT}`;
const app = `http://127.0.0.1:${APP_PORT}`;

let failures = 0;
/** Kill a spawned process together with its children. */
const stop = (child) => {
  if (!child || child.killed) return;
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    try {
      child.kill('SIGKILL');
    } catch {
      /* already gone */
    }
  }
};

const check = (label, cond, extra = '') => {
  if (cond) console.log(`  ✔ ${label}`);
  else {
    failures += 1;
    console.log(`  ✘ ${label} ${extra}`);
  }
};

function run(cmd, args, env = {}, waitForPort) {
  return new Promise((resolve, reject) => {
    // detached: `npx next dev` spawns the real server as a child, so the whole
    // process group has to be killed or a stale dev server stays behind and
    // blocks the next run ("Another next dev server is already running").
    const child = spawn(cmd, args, {
      cwd: path.resolve(import.meta.dirname, '..'),
      env: { ...process.env, ...env },
      detached: true,
    });
    let out = '';
    const onData = (d) => {
      out += d.toString();
      if (waitForPort && out.includes(waitForPort)) resolve({ child, out });
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', (d) => (out += d.toString()));
    child.on('exit', (code) => (waitForPort ? reject(new Error(`exited ${code}\n${out}`)) : resolve({ child, out, code })));
    setTimeout(() => waitForPort && resolve({ child, out }), 60000).unref();
  });
}

async function main() {
  console.log('\n1. fixture site');
  const fixture = await run('node', ['test/fixture-server.mjs'], { FIXTURE_PORT: String(PORT) }, 'fixture site on');
  check('fixture listening', true);
  await new Promise((r) => setTimeout(r, 300));

  console.log('\n2. crawl');
  const crawl = await run('node', ['scripts/crawl.mjs'], {
    SITE_BASE_URL: base,
    MEDIA_DATA_DIR: DATA_DIR,
    CRAWLER_MAX_PAGES: '5',
    SUPABASE_URL: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
  });
  const css = crawl.out.includes('items in') ? '' : `\n${crawl.out}`;
  check('crawl produced output', crawl.out.includes('[crawl] finished'), css);

  const index = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'index.json'), 'utf8'));
  check('3 sections discovered', index.sections.length === 3, JSON.stringify(index.sections.map((s) => s.slug)));
  const all = [];
  for (const s of index.sections) {
    const file = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'items', `${s.slug}.json`), 'utf8'));
    all.push(...file.items);
  }
  check('7 items crawled', all.length === 7, `${all.length}`);

  const chosen = all.find((i) => i.title.includes('The Chosen'));
  check('chosen item found', Boolean(chosen));
  const kinds = new Set((chosen?.links || []).map((l) => l.kind));
  check('download link classified', kinds.has('download'), [...kinds].join(','));
  check('stream link classified', kinds.has('stream'), [...kinds].join(','));
  check('embed link classified', kinds.has('embed'), [...kinds].join(','));
  check('subtitle link classified', kinds.has('subtitle'), [...kinds].join(','));
  check('poster captured', Boolean(chosen?.poster && chosen.poster.startsWith(base)));
  check(
    'pagination followed (gamma has 2 pages)',
    index.sections.find((s) => s.slug === 'gamma')?.item_count === 2,
  );
  const torrent = all.find((i) => (i.links || []).some((l) => l.kind === 'torrent'));
  check('magnet/torrent classified', Boolean(torrent));

  console.log('\n3. incremental crawl keeps first_seen');
  const before = chosen.first_seen;
  await run('node', ['scripts/crawl.mjs'], {
    SITE_BASE_URL: base,
    MEDIA_DATA_DIR: DATA_DIR,
    CRAWLER_MAX_PAGES: '5',
    SUPABASE_URL: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
  });
  const index2 = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'index.json'), 'utf8'));
  check('still 7 items (no duplicates)', index2.totals.items === 7, `${index2.totals.items}`);
  check('run history recorded', (index2.runs || []).length === 2, `${(index2.runs || []).length}`);

  console.log('\n4. next app + API');
  process.env.NEXT_TELEMETRY_DISABLED = '1';
  const next = await run('npx', ['next', 'dev', '-H', '127.0.0.1', '-p', String(APP_PORT)], {
    MEDIA_DATA_DIR: DATA_DIR,
    SUPABASE_URL: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
    NEXT_TELEMETRY_DISABLED: '1',
  }, 'Ready');

  const get = async (p) => {
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch(app + p);
        if (res.status < 500) return { status: res.status, text: await res.text(), type: res.headers.get('content-type') };
      } catch {
        /* booting */
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
    throw new Error(`no response for ${p}`);
  };

  const idx = JSON.parse((await get('/api/index')).text);
  check('/api/index returns 3 sections', idx.sections?.length === 3, idx.sections?.length);
  check('/api/index exposes endpoint paths', Boolean(idx.sections?.[0]?.endpoints?.items));

  const sec = JSON.parse((await get('/api/section/alpha')).text);
  check('/api/section/alpha returns 3 items', sec.items?.length === 3, sec.items?.length);
  check('section items carry links', sec.items?.every((i) => Array.isArray(i.links)));

  const dl = JSON.parse((await get('/api/section/alpha?kind=download')).text);
  check('/api/section?kind=download filters', dl.items.every((i) => i.links.every((l) => l.kind === 'download')));

  const item = JSON.parse((await get(`/api/item/${sec.items[0].id}`)).text);
  check('/api/item works', Boolean(item.item?.id));

  const links = JSON.parse((await get('/api/links?kind=stream')).text);
  check('/api/links returns stream rows', links.links?.length > 0 && links.links.every((l) => l.kind === 'stream'));

  const allRes = JSON.parse((await get('/api/all?limit=5')).text);
  check('/api/all returns every section', allRes.sections?.length === 3);

  const search = JSON.parse((await get('/api/search?q=chosen')).text);
  check('/api/search finds the item', search.items?.length >= 1);

  const m3u = await get('/api/section/alpha?format=m3u8');
  check('m3u8 playlist exported', m3u.text.startsWith('#EXTM3U'));

  const txt = await get('/api/section/alpha?format=txt');
  check('txt export works', txt.text.includes('# alpha'));

  const home = await get('/');
  check('home page renders sections', home.text.includes('Alpha') && home.text.includes('Beta'));
  const sectionPage = await get('/section/gamma');
  check('section page renders cards', sectionPage.text.includes('Blue Box'));
  const itemPage = await get(`/item/${sec.items[0].id}`);
  check('item page renders link groups', itemPage.text.includes('Download links'));
  const img = await get('/api/img?u=' + encodeURIComponent(`${base}/poster.svg`));
  check('poster proxy works', img.status === 200);

  const full = JSON.parse((await get('/api/index.json?full=1')).text);
  check('full export inlines items', full.sections.every((s) => Array.isArray(s.items)));

  stop(next.child);
  stop(fixture.child);
  await fs.rm(DATA_DIR, { recursive: true, force: true });

  console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
