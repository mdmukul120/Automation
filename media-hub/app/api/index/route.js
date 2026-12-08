import { apiDriver, readIndex } from '@/lib/api-data.mjs';

export const runtime = 'nodejs';

/**
 * Small, cache friendly catalogue:
 * sections + totals + the last crawl runs. Use /api/index.json for everything.
 */
export async function GET() {
  const index = await readIndex();
  return Response.json(
    {
      ok: true,
      driver: apiDriver(),
      generated_at: index.generated_at,
      base_url: index.base_url || null,
      totals: index.totals || {
        sections: index.sections?.length || 0,
        items: (index.sections || []).reduce((n, s) => n + (s.item_count || 0), 0),
      },
      sections: (index.sections || []).map((s) => ({
        slug: s.slug,
        name: s.name,
        source: s.source || null,
        url: s.url,
        item_count: s.item_count || 0,
        with_links: s.with_links || 0,
        last_crawled: s.last_crawled || null,
        endpoints: {
          items: `/api/section/${s.slug}`,
          downloads: `/api/section/${s.slug}?kind=download`,
          streams: `/api/section/${s.slug}?kind=stream`,
        },
      })),
      crawl: (index.runs || []).slice(0, 5),
    },
    { headers: { 'cache-control': 'public, s-maxage=30, stale-while-revalidate=120' } },
  );
}
