import { fetchBuffer } from '@/lib/http.mjs';

export const runtime = 'nodejs';

/**
 * GET /api/img?u=<encoded poster url>
 * Poster proxy with an explicit host allow list, so it can never be used as an
 * open proxy. Allowed hosts come from IMAGE_HOSTS (comma separated) and the
 * source site origin; if IMAGE_HOSTS is unset every https host is allowed.
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const target = searchParams.get('u');
  if (!target) return new Response('missing u', { status: 400 });

  let url;
  try {
    url = new URL(target);
  } catch {
    return new Response('bad url', { status: 400 });
  }
  if (!/^https?:$/.test(url.protocol)) return new Response('bad protocol', { status: 400 });

  const allow = (process.env.IMAGE_HOSTS || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  const host = url.hostname.toLowerCase();
  const siteHost = (() => {
    try {
      return new URL(process.env.SITE_BASE_URL || 'https://chinfetcher.vercel.app').hostname;
    } catch {
      return '';
    }
  })();

  const hostOk =
    !allow.length ||
    allow.some((a) => host === a || host.endsWith(`.${a}`)) ||
    (siteHost && (host === siteHost || host.endsWith(`.${siteHost}`)));
  if (!hostOk) return new Response('host not allowed', { status: 403 });

  try {
    const { buffer, contentType } = await fetchBuffer(url.href, { referer: process.env.SITE_BASE_URL || '' });
    // archive.org thumbnails are always jpeg/svg-ish; keep whatever came back
    return new Response(buffer, {
      headers: {
        'content-type': contentType || 'image/jpeg',
        'cache-control': 'public, max-age=86400, s-maxage=604800, immutable',
        'access-control-allow-origin': '*',
      },
    });
  } catch {
    return new Response('upstream error', { status: 502 });
  }
}
