import { readFile } from 'node:fs/promises';
let cached, expiry = 0;
export async function readCatalog() {
  if (cached && Date.now() < expiry) return cached;
  let warning = null;
  if (process.env.SNAPSHOT_REPOSITORY) {
    const repo = process.env.SNAPSHOT_REPOSITORY;
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('Invalid SNAPSHOT_REPOSITORY');
    const path = (process.env.SNAPSHOT_PATH || 'myflixbd-hub/data/catalog.json').split('/').map(encodeURIComponent).join('/');
    const ref = encodeURIComponent(process.env.SNAPSHOT_REF || 'arena/5ff18385-automation');
    try {
      const response = await fetch(`https://api.github.com/repos/${repo}/contents/${path}?ref=${ref}`, {
        headers: { accept: 'application/vnd.github.raw+json', ...(process.env.SNAPSHOT_TOKEN ? { authorization: `Bearer ${process.env.SNAPSHOT_TOKEN}` } : {}) },
        signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) throw new Error(`GitHub snapshot HTTP ${response.status}`);
      const data = await response.json();
      if (!Array.isArray(data.items) || !Array.isArray(data.sections)) throw new Error('Invalid remote snapshot');
      cached = { ...data, snapshot_origin: 'github' }; expiry = Date.now() + 60000;
      return cached;
    } catch (e) { warning = `${e.message}; using bundled snapshot`; }
  }
  const data = JSON.parse(await readFile(new URL('../data/catalog.json', import.meta.url), 'utf8'));
  cached = { ...data, snapshot_origin: 'bundled', snapshot_warning: warning }; expiry = Date.now() + 60000;
  return cached;
}
