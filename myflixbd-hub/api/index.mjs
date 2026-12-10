import { readCatalog } from '../lib/catalog.mjs';
import { queryCatalog } from '../lib/api.mjs';
export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD'); res.statusCode = 405; return res.end(JSON.stringify({ error: 'Method not allowed' })); }
  try {
    const url = new URL(req.url, 'http://catalog.local');
    // Vercel rewrite passes the original API path as `route`.
    const route = url.searchParams.get('route');
    url.searchParams.delete('route');
    if (route) url.pathname = `/api/${route}`;
    const result = queryCatalog(await readCatalog(), url.href);
    res.statusCode = result.status;
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=120');
    res.end(req.method === 'HEAD' ? undefined : JSON.stringify(result.body));
  } catch (e) {
    console.error('Catalog API:', e.message);
    res.statusCode = 503; res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ error: 'Catalog is temporarily unavailable' }));
  }
}
