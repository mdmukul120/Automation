import { readItem } from '@/lib/api-data.mjs';

export const runtime = 'nodejs';

/** GET /api/item/<id> — one item with every classified link. */
export async function GET(_request, ctx) {
  const params = await ctx.params;
  const item = await readItem(params.id);
  if (!item) return Response.json({ ok: false, error: 'not found' }, { status: 404 });
  return Response.json(
    { ok: true, item },
    { headers: { 'cache-control': 'public, s-maxage=300, stale-while-revalidate=900' } },
  );
}
