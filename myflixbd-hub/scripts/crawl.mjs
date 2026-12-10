import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { crawl } from '../lib/crawl.mjs';
const file = resolve(process.env.CATALOG_FILE || 'data/catalog.json');
const catalog = JSON.parse(await readFile(file, 'utf8'));
if (process.argv.includes('--retry-failures')) {
  const queued = new Set(catalog.crawl.queue.map(t => t.url));
  for (const f of catalog.crawl.failures) if (!queued.has(f.url)) catalog.crawl.queue.push({ url: f.url, kind: f.kind, attempts: 0 });
}
async function checkpoint(value) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, JSON.stringify(value, null, 2) + '\n');
  await rename(`${file}.tmp`, file);
}
try {
  const run = await crawl(catalog, { checkpoint });
  console.log(JSON.stringify({ ...run, pending: catalog.crawl.queue.length, unresolved: catalog.crawl.failures.length }, null, 2));
  if (!run.succeeded) process.exitCode = 1;
} catch (e) { console.error(e.message); process.exitCode = 1; }
