import { searchAll } from '@/lib/api-data.mjs';

export const runtime = 'nodejs';

/** GET /api/search?q=chosen&section=&kind=&limit= */
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get('q');
  if (!q) return Response.json({ ok: false, error: 'q is required' }, { status: 400 });
  const items = await searchAll(q, {
    section: searchParams.get('section') || undefined,
    kind: searchParams.get('kind') || undefined,
    limit: Math.min(Number(searchParams.get('limit') || 40), 200),
  });
  return Response.json({ ok: true, q, count: items.length, items });
}
