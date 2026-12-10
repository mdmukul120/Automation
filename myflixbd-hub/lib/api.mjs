export function queryCatalog(catalog, input) {
  const url = new URL(input, 'http://catalog.local');
  const path = url.pathname.replace(/\/$/, '');
  const p = url.searchParams;
  const meta = { updated_at: catalog.updated_at, source: catalog.source, snapshot_origin: catalog.snapshot_origin || 'bundled', warning: catalog.snapshot_warning || null };
  const status = { cycle: catalog.crawl.cycle, complete: catalog.crawl.complete, pending: catalog.crawl.queue.length, unresolved: catalog.crawl.failures.length, last_run: catalog.crawl.runs[0] || null };
  if (path === '/api/stats') return { status: 200, body: { ...meta, total: catalog.items.length, crawl: status, failures: catalog.crawl.failures, with_streams: catalog.items.filter(i => i.links.some(l => l.kind !== 'download')).length } };
  if (path === '/api/sections') return { status: 200, body: { ...meta, sections: catalog.sections.map(s => ({ ...s, count: catalog.items.filter(i => i.sections.includes(s.slug)).length })) } };
  const itemMatch = path.match(/^\/api\/item\/([^/]+)$/);
  if (itemMatch) {
    const item = catalog.items.find(i => i.id === itemMatch[1]);
    return { status: item ? 200 : 404, body: item ? { ...meta, item } : { error: 'Item not found' } };
  }
  const sectionMatch = path.match(/^\/api\/section\/([^/]+)$/);
  if (!['/api/all','/api/search','/api/links'].includes(path) && !sectionMatch) return { status: 404, body: { error: 'Endpoint not found' } };
  const section = sectionMatch ? decodeURIComponent(sectionMatch[1]) : p.get('section');
  if (section && !catalog.sections.some(s => s.slug === section)) return { status: 404, body: { error: 'Section not found' } };
  let items = catalog.items.filter(i => !section || i.sections.includes(section));
  const q = (p.get('q') || '').trim().toLocaleLowerCase();
  if (q) items = items.filter(i => `${i.title} ${i.description}`.toLocaleLowerCase().includes(q));
  if (p.get('type')) items = items.filter(i => i.type === p.get('type'));
  items.sort((a, b) => b.fetched_at.localeCompare(a.fetched_at) || a.id.localeCompare(b.id));
  const positive = (value, fallback, max) => /^\d+$/.test(value || '') && Number(value) > 0 ? Math.min(Number(value), max) : fallback;
  const page = positive(p.get('page'), 1, 1000000), limit = positive(p.get('limit'), 36, 200);
  if (path === '/api/links') items = items.flatMap(i => i.links.filter(l => !p.get('kind') || l.kind === p.get('kind')).map(l => ({ item_id: i.id, title: i.title, ...l })));
  const total = items.length;
  return { status: 200, body: { ...meta, crawl: status, total, page, limit, pages: Math.ceil(total / limit), [path === '/api/links' ? 'links' : 'items']: items.slice((page - 1) * limit, page * limit) } };
}
