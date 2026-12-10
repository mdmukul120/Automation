import { loadMatches, toCard } from '@/lib/feeds.mjs';

export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return new Response(null, { status: 204 });
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const full = searchParams.get('full') === '1';
  const status = searchParams.get('status');
  const sport = searchParams.get('sport');
  const q = (searchParams.get('q') || '').toLowerCase();

  const { matches, sources, updatedAt, degraded } = await loadMatches();

  let list = full ? matches : matches.map(toCard);
  if (status && status !== 'all') list = list.filter((m) => m.status === status);
  if (sport && sport !== 'all') {
    const needle = sport.toLowerCase();
    list = list.filter((m) => (m.sportLabel || '').toLowerCase() === needle);
  }
  if (q) {
    list = list.filter((m) =>
      [m.title, m.league, m.sportLabel, m.team1?.name, m.team2?.name]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q))
    );
  }

  return Response.json(
    {
      ok: true,
      count: list.length,
      total: matches.length,
      degraded,
      updatedAt,
      sources,
      matches: list,
    },
    {
      headers: {
        'cache-control': 'public, s-maxage=30, stale-while-revalidate=300',
        'access-control-allow-origin': '*',
      },
    }
  );
}
