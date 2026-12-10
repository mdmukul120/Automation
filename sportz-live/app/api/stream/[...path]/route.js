import {
  defaultUserAgent,
  isDashManifest,
  isPlaylist,
  isSafeRemoteUrl,
  readTarget,
  rewriteDashManifest,
  rewritePlaylist,
} from '@/lib/streams.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const PASSTHROUGH_HEADERS = [
  'content-length',
  'content-range',
  'accept-ranges',
  'last-modified',
  'etag',
];

function corsHeaders(extra = {}) {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,HEAD,OPTIONS',
    'access-control-allow-headers': 'Range,Content-Type',
    'access-control-expose-headers': 'Content-Length,Content-Range,Accept-Ranges',
    ...extra,
  };
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function GET(request, { params }) {
  const { path } = await params;
  const [token, ...restParts] = path || [];
  const target = readTarget(token);

  if (!target) {
    return new Response('Invalid stream token', { status: 403, headers: corsHeaders() });
  }

  let origin = target.url;
  const rest = restParts.join('/');
  if (rest) {
    origin = origin.endsWith('/') ? `${origin}${rest}` : `${origin}/${rest}`;
  }
  const incoming = new URL(request.url).search;
  if (incoming) origin += incoming;

  if (!isSafeRemoteUrl(origin)) {
    return new Response('Blocked stream host', { status: 400, headers: corsHeaders() });
  }

  const headers = {
    'user-agent': target.ua || defaultUserAgent(),
    accept: '*/*',
  };
  if (target.ref) headers.referer = target.ref;
  const range = request.headers.get('range');
  if (range) headers.range = range;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  try {
    const upstream = await fetch(origin, {
      headers,
      signal: controller.signal,
      redirect: 'follow',
      cache: 'no-store',
    });

    if (!upstream.ok && upstream.status !== 206) {
      return new Response(`Upstream responded ${upstream.status}`, {
        status: 502,
        headers: corsHeaders(),
      });
    }

    const contentType = upstream.headers.get('content-type') || '';

    // HLS: rewrite every child URI (variants, segments, AES keys, init maps)
    if (isPlaylist(contentType, origin)) {
      const text = await upstream.text();
      const rewritten = rewritePlaylist(text, origin, { ua: target.ua, ref: target.ref });
      return new Response(rewritten, {
        status: 200,
        headers: corsHeaders({
          'content-type': 'application/vnd.apple.mpegurl; charset=utf-8',
          'cache-control': 'no-store',
        }),
      });
    }

    // DASH: give relative manifests a proxied BaseURL
    if (isDashManifest(contentType, origin)) {
      const text = await upstream.text();
      const rewritten = rewriteDashManifest(text, origin, { ua: target.ua, ref: target.ref });
      return new Response(rewritten, {
        status: 200,
        headers: corsHeaders({
          'content-type': 'application/dash+xml; charset=utf-8',
          'cache-control': 'no-store',
        }),
      });
    }

    const passthrough = corsHeaders({
      'content-type': contentType || 'application/octet-stream',
      'cache-control': 'public, max-age=60',
    });
    for (const name of PASSTHROUGH_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) passthrough[name] = value;
    }

    return new Response(upstream.body, { status: upstream.status, headers: passthrough });
  } catch (error) {
    return new Response(`Stream proxy error: ${error?.message || error}`, {
      status: 504,
      headers: corsHeaders(),
    });
  } finally {
    clearTimeout(timer);
  }
}
