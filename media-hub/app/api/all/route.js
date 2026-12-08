import { readIndex, readSection } from '@/lib/api-data.mjs';

export const runtime = 'nodejs';

/**
 * GET /api/all — every section with all of its items in one payload.
 *   ?limit=50            items per section (default 100, max 1000)
 *   ?sections=a,b        restrict to those sections
 *   ?with=links          only items carrying media links
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const limit = Math.min(Number(searchParams.get('limit') || 100), 1000);
  const only = (searchParams.get('sections') || '').split(',').filter(Boolean);
  const withLinks = searchParams.get('with') === 'links';
  const index = await readIndex();

  const sections = (index.sections || []).filter((s) => !only.length || only.includes(s.slug));
  const payload = [];
  let total = 0;

  for (const s of sections) {
    let items = await readSection(s.slug);
    if (withLinks) items = items.filter((i) => i.has_media);
    total += items.length;
    payload.push({
      ...s,
      returned: Math.min(items.length, limit),
      items: items.slice(0, limit),
    });
  }

  return Response.json(
    {
      ok: true,
      generated_at: index.generated_at,
      totals: { sections: sections.length, items: total },
      sections: payload,
    },
    { headers: { 'cache-control': 'public, s-maxage=120, stale-while-revalidate=600' } },
  );
}
