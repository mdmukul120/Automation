import { allItems, readSection } from '@/lib/api-data.mjs';

export const runtime = 'nodejs';

/**
 * GET /api/links?kind=download|stream|embed|subtitle|torrent&section=&q=&limit=
 * Flat link feed — one row per link, handy for players and HDHomeRun style apps.
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const kind = searchParams.get('kind');
  const section = searchParams.get('section');
  const q = (searchParams.get('q') || '').toLowerCase();
  const limit = Math.min(Number(searchParams.get('limit') || 500), 5000);

  const items = section ? await readSection(section) : await allItems(5000);
  const rows = [];
  for (const item of items) {
    if (q && !item.title.toLowerCase().includes(q)) continue;
    for (const link of item.links || []) {
      if (kind && link.kind !== kind) continue;
      if (['page', 'image'].includes(link.kind)) continue;
      rows.push({
        section: item.section,
        item_id: item.id,
        title: item.title,
        poster: item.poster,
        page: item.url,
        kind: link.kind,
        host: link.host,
        label: link.label,
        quality: link.quality,
        size: link.size?.raw || null,
        direct: Boolean(link.is_direct_file),
        url: link.url,
      });
      if (rows.length >= limit) break;
    }
    if (rows.length >= limit) break;
  }

  return Response.json(
    { ok: true, count: rows.length, kind: kind || 'all', links: rows },
    { headers: { 'cache-control': 'public, s-maxage=120, stale-while-revalidate=600' } },
  );
}
