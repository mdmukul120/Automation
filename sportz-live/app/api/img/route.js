/**
 * Logo proxy with a deterministic SVG fallback.
 *
 * Why: the old page hot-linked logos and depended on a single worker; when a
 * logo 404s or the CDN blocks the referer the card showed a broken image.
 * Here every logo is fetched server-side (allow-listed hosts only) and a dead
 * logo becomes a clean initials badge, so cards never break.
 */

const ALLOWED_HOSTS = [
  'img.sofascore.com',
  'api.sofascore.com',
  'cdn.jsdelivr.net',
  'raw.githubusercontent.com',
  'github.com',
  'a.espncdn.com',
  'a1.espncdn.com',
  'a2.espncdn.com',
  'a3.espncdn.com',
  'a4.espncdn.com',
  'pbs.twimg.com',
  'encrypted-tbn0.gstatic.com',
  'thumb.wikimedia.org',
  'upload.wikimedia.org',
  'i.ibb.co',
  'crystalpng.com',
  'tstatic.akash-go.com',
  'web.aynaott.com',
  's3.aynaott.com',
  'assets-prod.services.toffeelive.com',
  'sportz-obiram.emonsa4.workers.dev',
  'www.shutterstock.com',
  'img.magnific.com',
  'media.istockphoto.com',
  'static.vecteezy.com',
];

const MAX_BYTES = 3 * 1024 * 1024;

function initials(label) {
  const parts = String(label || '?')
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function fallback(label, status = 200) {
  const text = initials(label).replace(/[<>&"']/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#2a2a36"/><stop offset="1" stop-color="#14141c"/></linearGradient></defs>
<circle cx="48" cy="48" r="46" fill="url(#g)" stroke="rgba(255,255,255,.16)" stroke-width="2"/>
<text x="48" y="58" text-anchor="middle" font-family="Outfit,Segoe UI,Roboto,sans-serif" font-size="32" font-weight="700" fill="#d6d9e1">${text}</text>
</svg>`;
  return new Response(svg, {
    status,
    headers: {
      'content-type': 'image/svg+xml; charset=utf-8',
      'cache-control': 'public, max-age=600, s-maxage=86400',
    },
  });
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const raw = searchParams.get('url');
  const label = searchParams.get('label') || '';

  if (!raw) return fallback(label, 400);

  let target;
  try {
    target = new URL(raw);
  } catch {
    return fallback(label, 400);
  }

  if (!/^https?:$/.test(target.protocol)) return fallback(label, 400);
  if (!ALLOWED_HOSTS.includes(target.hostname)) return fallback(label);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch(target.toString(), {
      signal: controller.signal,
      headers: {
        accept: 'image/avif,image/webp,image/png,image/svg+xml,image/*;q=0.8,*/*;q=0.5',
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36',
      },
      next: { revalidate: 86400 },
    });

    if (!res.ok) return fallback(label);

    const type = res.headers.get('content-type') || '';
    if (!type.startsWith('image/')) return fallback(label);

    const buffer = await res.arrayBuffer();
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_BYTES) return fallback(label);

    return new Response(buffer, {
      headers: {
        'content-type': type,
        'cache-control': 'public, max-age=3600, s-maxage=604800, stale-while-revalidate=2592000',
      },
    });
  } catch {
    return fallback(label);
  } finally {
    clearTimeout(timer);
  }
}
