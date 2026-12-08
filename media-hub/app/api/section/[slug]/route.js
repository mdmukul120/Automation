import { readIndex, readSection } from '@/lib/api-data.mjs';

export const runtime = 'nodejs';

/**
 * GET /api/section/<slug>
 *   ?kind=download|stream|embed|subtitle|torrent   filter items that have that link kind
 *   ?q=text        search inside the section
 *   ?with=links    only items that carry at least one media link
 *   ?page=1&limit=60
 *   ?format=json|m3u8|txt
 *
 * Returns every item of one section together with its classified links.
 */
export async function GET(request, ctx) {
  // Next 15+ hands params in as a promise
  const params = await ctx.params;
  const { searchParams } = new URL(request.url);
  const kind = searchParams.get('kind');
  const q = (searchParams.get('q') || '').toLowerCase();
  const withLinks = ['1', 'true', 'links'].includes(searchParams.get('with') || '');
  const format = searchParams.get('format') || 'json';
  const limit = Math.min(Number(searchParams.get('limit') || 200), 1000);
  const page = Math.max(1, Number(searchParams.get('page') || 1));

  const index = await readIndex();
  const section = (index.sections || []).find((s) => s.slug === params.slug);
  let items = await readSection(params.slug);

  if (kind) items = items.filter((i) => (i.links || []).some((l) => l.kind === kind));
  if (withLinks) items = items.filter((i) => i.has_media);
  if (q) items = items.filter((i) => `${i.title} ${(i.links || []).map((l) => l.url).join(' ')}`.toLowerCase().includes(q));

  const total = items.length;
  const paged = items.slice((page - 1) * limit, page * limit);

  if (format === 'm3u8') return m3u(paged, params.slug);
  if (format === 'txt') return txt(paged, params.slug);

  return Response.json(
    {
      ok: true,
      section: section ? { slug: section.slug, name: section.name, url: section.url } : { slug: params.slug, name: params.slug },
      total,
      page,
      limit,
      count: paged.length,
      items: paged.map((i) => ({
        id: i.id,
        title: i.title,
        url: i.url,
        poster: i.poster,
        year: i.year ?? null,
        source: i.source || null,
        collection: i.collection || null,
        quality: i.quality,
        languages: i.languages,
        season: i.season,
        episode: i.episode,
        size: i.size_raw,
        has_media: i.has_media,
        summary: i.summary,
        links: (i.links || []).filter((l) => !kind || l.kind === kind),
        first_seen: i.first_seen,
        last_seen: i.last_seen,
      })),
    },
    { headers: { 'cache-control': 'public, s-maxage=120, stale-while-revalidate=600' } },
  );
}

function m3u(items, slug) {
  const lines = ['#EXTM3U'];
  for (const item of items) {
    for (const link of item.links || []) {
      if (!['stream', 'embed'].includes(link.kind)) continue;
      lines.push(`#EXTINF:-1 tvg-logo="${item.poster || ''}" group-title="${slug}",${item.title.replace(/,/g, ' ')}`);
      lines.push(link.url);
    }
  }
  return new Response(lines.join('\n'), {
    headers: { 'content-type': 'audio/x-mpegurl; charset=utf-8', 'cache-control': 'public, s-maxage=300' },
  });
}

function txt(items, slug) {
  const lines = [`# ${slug}`];
  for (const item of items) {
    const media = (item.links || []).filter((l) => ['download', 'stream', 'embed', 'torrent'].includes(l.kind));
    if (!media.length) continue;
    lines.push(`\n${item.title}\npage: ${item.url}`);
    for (const l of media) lines.push(`[${l.kind}] ${l.url}`);
  }
  return new Response(lines.join('\n'), {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, s-maxage=300' },
  });
}
