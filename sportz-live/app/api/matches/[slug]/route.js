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
      'cache-control': 'private, no-store',
      'access-control-allow-origin': '*',
    },
  });
}
