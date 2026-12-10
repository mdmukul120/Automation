import test from 'node:test';
import assert from 'node:assert/strict';
import { listing, parseDetail, safeUrl } from '../lib/parser.mjs';
import { queryCatalog } from '../lib/api.mjs';
import { crawl } from '../lib/crawl.mjs';
const base = 'https://media.example';
const movie = `${base}/movie/example/`;
const html = `<html><head><meta property="og:image" content="/poster.webp"></head><body>
<header><a href="/movie-genre/hindi/">Hindi</a></header>
<article><h1>Example (2026) Hindi</h1><div class="genres"><a href="/movie-genre/comedy/">Comedy</a></div>
<a href="https://download.example/opaque-id">Download 1080p</a>
<a href="https://download.example/opaque-id">Download 1080p</a>
<a href="https://adult.example/stream">Watch Adult</a>
<a href="javascript:alert(1)">Download</a>
<video><source src="https://cdn.example/main.mp4"></video>
<iframe src="https://player.example/embed/123"></iframe>
<button data-stream="https://cdn.example/backup.m3u8">Server 2</button>
<script type="application/json">{"episodes":[{"title":"Episode 1","file":"https://cdn.example/e1.m3u8"},{"title":"Episode 2","file":"https://cdn.example/e2.m3u8"}]}</script>
<script>player.setup({file:"https:\\/\\/cdn.example\\/literal.m3u8"});</script>
</article></body></html>`;
const empty = () => ({ version: 1, source: base, updated_at: null, sections: [], items: [], crawl: { cycle: 0, queue: [], seen: [], failures: [], runs: [], complete: false } });
test('URL gate rejects unsafe, empty and adult links', () => {
  for (const value of [undefined, '', 'javascript:alert(1)', 'https://adult.example/x','https://user:secret@media.example/']) assert.equal(safeUrl(value, base), null);
});
test('listing discovers all pagination links and separates category slugs', () => {
  const result = listing(`<nav><a href="/movie-genre/hindi/">Hindi</a><a href="/tv-genre/hindi/">Hindi</a></nav><a href="/movie/example/">Movie</a><a href="/tv-show/demo/">Series</a><a href="/movie/page/2/">2</a><a href="/movie/page/3/">3</a><a href="https://other.example/movie/other/">Other</a>`, base);
  assert.equal(result.details.length, 2);
  assert.ok(result.pages.includes(`${base}/movie/page/3/`));
  assert.deepEqual(result.sections.map(s => s.slug).sort(), ['movie-genre-hindi','tv-genre-hindi']);
});
test('nested sitemap parsing is same-origin and includes title URLs', () => {
  const result = listing(`<sitemapindex><sitemap><loc>${base}/movies-2.xml</loc></sitemap><url><loc>${movie}</loc></url><url><loc>https://off.example/external.xml</loc></url></sitemapindex>`, base);
  assert.deepEqual(result.pages, [`${base}/movies-2.xml`]);
  assert.deepEqual(result.details, [movie]);
});
test('parser collects downloads, native players, data attributes, JSON episodes and literals', () => {
  const item = parseDetail(html, movie);
  assert.equal(item.poster, `${base}/poster.webp`);
  assert.equal(item.links.filter(l => l.kind === 'download').length, 1);
  assert.ok(item.links.some(l => l.url === 'https://cdn.example/literal.m3u8'));
  assert.ok(item.links.some(l => l.url === 'https://cdn.example/e2.m3u8'));
  assert.ok(item.links.some(l => l.kind === 'embed'));
  assert.equal(item.links.length, 7);
  assert.deepEqual(item.sections.sort(), ['movie-genre-comedy', 'movies']);
  assert.ok(!item.links.some(l => /undefined|adult/.test(l.url)));
});
test('absent player is explicitly reported and missing title fails', () => {
  assert.equal(parseDetail('<h1>Example</h1>', movie).stream_status, 'not_exposed_in_html');
  assert.throws(() => parseDetail('<p>Denied</p>', movie), /title/);
});
test('API supports section, search, links, item, pagination validation and 404', () => {
  const catalog = empty(), item = parseDetail(html, movie);
  catalog.items = [item]; catalog.sections = item.section_records;
  assert.equal(queryCatalog(catalog, '/api/all?limit=-5&page=NaN').body.limit, 36);
  assert.equal(queryCatalog(catalog, '/api/all?limit=9999').body.limit, 200);
  assert.equal(queryCatalog(catalog, '/api/section/movies').body.total, 1);
  assert.equal(queryCatalog(catalog, '/api/search?q=no-match').body.total, 0);
  assert.equal(queryCatalog(catalog, '/api/links?kind=download').body.total, 1);
  assert.equal(queryCatalog(catalog, `/api/item/${item.id}`).body.item.title, item.title);
  assert.equal(queryCatalog(catalog, '/api/section/unknown').status, 404);
  assert.equal(queryCatalog(catalog, '/api/nope').status, 404);
});
function mockSite({ fail = false, blocked = false } = {}) {
  return async url => {
    const path = new URL(url).pathname;
    if (path === '/robots.txt') return new Response(blocked ? 'User-agent: *\nDisallow: /movie/example/' : 'User-agent: *\nAllow: /');
    if (path === '/movie/example/') return new Response(fail ? 'Unavailable' : html, { status: fail ? 503 : 200 });
    if (path === '/wp-sitemap.xml' || path === '/sitemap_index.xml') return new Response('Missing', { status: 404 });
    if (path === '/movie-genre/comedy/') return new Response(`<a href="${movie}">Example</a>`);
    return new Response(`<a href="${movie}">Example</a><a href="/movie-genre/comedy/">Comedy</a>`);
  };
}
test('budget checkpoint resumes remaining work without losing titles', async () => {
  const catalog = empty(); let checkpoints = 0;
  await crawl(catalog, { base, budget: 1, delay: 0, fetcher: mockSite(), checkpoint: async () => checkpoints++ });
  assert.ok(catalog.crawl.queue.length > 0);
  assert.equal(catalog.crawl.complete, false);
  await crawl(catalog, { base, budget: 100, delay: 0, fetcher: mockSite() });
  assert.equal(catalog.items.length, 1);
  assert.equal(catalog.crawl.complete, true);
  assert.equal(catalog.crawl.failures.length, 0);
  assert.ok(catalog.items[0].sections.includes('movie-genre-comedy'));
  assert.ok(checkpoints > 0);
});
test('failure preserves previous links and is retried next cycle', async () => {
  const catalog = empty();
  await crawl(catalog, { base, budget: 100, delay: 0, fetcher: mockSite() });
  const before = JSON.stringify(catalog.items);
  await crawl(catalog, { base, budget: 100, delay: 0, fetcher: mockSite({ fail: true }) });
  assert.equal(JSON.stringify(catalog.items), before);
  assert.equal(catalog.crawl.complete, false);
  assert.ok(catalog.crawl.failures.some(f => f.url === movie));
  await crawl(catalog, { base, budget: 100, delay: 0, fetcher: mockSite() });
  assert.equal(catalog.crawl.failures.length, 0);
  assert.equal(catalog.items.length, 1);
});
test('robots disallow is enforced and failure is visible', async () => {
  const catalog = empty();
  await crawl(catalog, { base, budget: 100, delay: 0, fetcher: mockSite({ blocked: true }) });
  assert.equal(catalog.items.length, 0);
  assert.ok(catalog.crawl.failures.some(f => /robots/.test(f.error)));
});
test('unavailable robots fails closed', async () => {
  await assert.rejects(crawl(empty(), { base, budget: 1, delay: 0, fetcher: async () => new Response('', { status: 503 }) }), /robots/);
});
test('HTTP handler supports Vercel rewrite, HEAD, missing routes and rejects writes', async () => {
  const { default: handler } = await import('../api/index.mjs');
  const invoke = async (url, method = 'GET') => {
    const response = { headers: {}, statusCode: 200, setHeader(k, v) { this.headers[k] = v; }, end(value) { this.body = value; } };
    await handler({ url, method }, response);
    return response;
  };
  const rewritten = await invoke('/api/index?route=all&limit=1');
  assert.equal(rewritten.statusCode, 200);
  assert.equal(JSON.parse(rewritten.body).limit, 1);
  assert.ok(Array.isArray(JSON.parse(rewritten.body).items));
  assert.equal((await invoke('/api/stats', 'HEAD')).body, undefined);
  assert.equal((await invoke('/api/missing')).statusCode, 404);
  assert.equal((await invoke('/api/all', 'POST')).statusCode, 405);
});
