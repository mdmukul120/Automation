import { readFile, access } from 'node:fs/promises';
const c = JSON.parse(await readFile('data/catalog.json', 'utf8'));
if (!Array.isArray(c.items) || !Array.isArray(c.sections)) throw new Error('Invalid catalog');
await access('public/index.html');
console.log(`Ready: ${c.items.length} catalog records. No remote crawl occurs during builds.`);
