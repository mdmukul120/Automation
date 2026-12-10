import { cookies } from 'next/headers';
import { loadMatches } from '@/lib/feeds.mjs';
import { AUTH_COOKIE, checkPassword, verifyToken } from '@/lib/auth.mjs';

export const dynamic = 'force-dynamic';

/**
 * M3U export that keeps everything the flat upstream playlist dropped:
 * per-server user-agent, referer and ClearKey DRM (kid:key).
 *
 *   /api/playlist              → every match, every server (also /api/playlist.m3u)
 *   /api/playlist?status=live  → only live matches
 *   /api/playlist?sport=Cricket → only one sport
 */
export async function GET(request) {
  try {
  const { searchParams } = new URL(request.url);
  const pw = searchParams.get('pw');
  const cookieStore = await cookies();
  const authed = verifyToken(cookieStore.get(AUTH_COOKIE)?.value) || (pw ? checkPassword(pw) : false);
  if (!authed) {
    return new Response('#EXTM3U\n# Unauthorized — add ?pw=<password> or log in on the page first\n', {
      status: 401,
      headers: { 'content-type': 'audio/x-mpegurl; charset=utf-8', 'cache-control': 'no-store' },
    });
  }

  const status = searchParams.get('status');
  const sport = searchParams.get('sport');
  const asJson = searchParams.get('format') === 'json';

  const { matches, updatedAt, sources } = await loadMatches();
  let list = matches;
  if (status && status !== 'all') list = list.filter((m) => m.status === status);
  if (sport) {
    const needle = sport.toLowerCase();
    list = list.filter((m) => (m.sportLabel || '').toLowerCase() === needle);
  }

  const lines = [
    '#EXTM3U',
    '# Sportz Live — ad-free match hub',
    `# Generated: ${updatedAt}`,
    `# Sources: ${sources.map((s) => `${s.label}=${s.ok ? 'ok' : 'down'}`).join(', ')}`,
    '',
  ];

  for (const match of list) {
    for (const server of match.servers) {
      lines.push(
        `#EXTINF:-1 tvg-id="${match.slug}" tvg-logo="${match.team1?.logo || ''}" group-title="${match.sportLabel}", ${match.title} - ${server.name}`
      );
      if (server.userAgent) lines.push(`#EXTVLCOPT:http-user-agent=${server.userAgent}`);
      if (server.referer) lines.push(`#EXTVLCOPT:http-referrer=${server.referer}`);
      if (server.drm === 'clearkey' && server.kid && server.key) {
        lines.push('#KODIPROP:inputstream.adaptive.license_type=clearkey');
        lines.push(`#KODIPROP:inputstream.adaptive.license_key=${server.kid}:${server.key}`);
      }
      lines.push(server.url, '');
    }
  }

    if (asJson) {
      return Response.json(
        { ok: true, count: lines.length, lines },
        { headers: { 'cache-control': 'no-store', 'access-control-allow-origin': '*' } }
      );
    }

    return new Response(lines.join('\n'), {
      headers: {
        'content-type': 'audio/x-mpegurl; charset=utf-8',
        'cache-control': 'public, s-maxage=30, stale-while-revalidate=300',
        'access-control-allow-origin': '*',
        'content-disposition': 'inline; filename="sportz-live.m3u"',
      },
    });
  } catch (error) {
    return Response.json(
      { ok: false, error: String(error?.message || error), stack: String(error?.stack || '').split('\n').slice(0, 6) },
      { status: 500 }
    );
  }
}
