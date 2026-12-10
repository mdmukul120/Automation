#!/usr/bin/env node
/**
 * Builds data/fallback.json — the bundled snapshot used when both live feeds are
 * unreachable at request time. Run it from CI (or by hand) to refresh the safety net:
 *
 *   node scripts/build-fallback.mjs                        # fetch the public feed
 *   node scripts/build-fallback.mjs ./Sports_data.json     # or use a local file
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const FEED_URL =
  process.env.SPORTS_JSON_URL ||
  'https://raw.githubusercontent.com/sm-monirulislam/Upcoming-and-Live-Sports-Data/refs/heads/main/Sports_data.json';

const { fromSportsJson } = await import('../lib/feeds.mjs');

const source = process.argv[2];
const payload = source
  ? JSON.parse(await readFile(source, 'utf8'))
  : await (await fetch(FEED_URL, { headers: { accept: 'application/json' } })).json();

const matches = fromSportsJson(payload).map((match) => ({
  ...match,
  // keep the snapshot small: 3 mirrors per match is plenty for a fallback
  servers: match.servers.slice(0, 3),
}));

const outDir = path.join(process.cwd(), 'data');
await mkdir(outDir, { recursive: true });
const file = path.join(outDir, 'fallback.json');
await writeFile(
  file,
  JSON.stringify(
    {
      meta: {
        generatedAt: new Date().toISOString(),
        source: source || FEED_URL,
        total: matches.length,
      },
      matches,
    },
    null,
    2
  )
);

console.log(`[fallback] wrote ${matches.length} matches -> ${file}`);
