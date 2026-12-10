import { getMatch } from '@/lib/feeds.mjs';

export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return new Response(null, { status: 204 });
}

export async function GET(_request, { params }) {
  const { slug } = await params;
  const match = await getMatch(decodeURIComponent(slug));

  if (!match) {
    return Response.json({ ok: false, error: 'match-not-found', slug }, { status: 404 });
  }

  return Response.json({ ok: true, match }, {
    headers: {
      'cache-control': 'public, s-maxage=30, stale-while-revalidate=300',
      'access-control-allow-origin': '*',
    },
  });
}
