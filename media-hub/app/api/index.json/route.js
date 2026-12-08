import { apiDriver, readIndex, readSection } from '@/lib/api-data.mjs';

export const runtime = 'nodejs';

/**
 * GET /api/index.json?full=1
 * Machine readable catalogue. Without ?full it is the same as /api/index.
 * With ?full=1 every section is included with all items.
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const full = searchParams.get('full') === '1' || searchParams.get('full') === 'true';
  const index = await readIndex();

  const body = {
    ok: true,
    driver: apiDriver(),
    generated_at: index.generated_at,
    base_url: index.base_url || null,
    totals: index.totals || null,
    sections: [],
    crawl: (index.runs || []).slice(0, 5),
  };

  for (const s of index.sections || []) {
    const meta = {
      slug: s.slug,
      name: s.name,
      source: s.source || null,
      url: s.url,
      item_count: s.item_count || 0,
      with_links: s.with_links || 0,
      last_crawled: s.last_crawled || null,
    };
    if (full) meta.items = (await readSection(s.slug)).map(strip);
    body.sections.push(meta);
  }

  return Response.json(body, {
    headers: { 'cache-control': full ? 'no-store' : 'public, s-maxage=30, stale-while-revalidate=120' },
  });
}

function strip(item) {
  return {
    id: item.id,
    title: item.title,
    url: item.url,
    poster: item.poster,
    quality: item.quality,
    languages: item.languages,
    season: item.season,
    episode: item.episode,
    links: item.links,
    has_media: item.has_media,
    last_seen: item.last_seen,
  };
}
