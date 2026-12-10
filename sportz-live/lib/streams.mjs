import crypto from 'node:crypto';

/**
 * Signed, stateless stream proxy helpers.
 *
 * Every playable URL is wrapped as `/api/stream/<token>/<rest>` where the token
 * carries the origin URL plus the user-agent / referer the origin demands. That
 * fixes three things at once:
 *   - upstreams that block hot-linking (referer + UA guards)
 *   - CORS-restricted playlists / segments
 *   - http:// streams on an https page (mixed content is refused by browsers)
 */

const SECRET =
  process.env.STREAM_SECRET ||
  process.env.AUTH_SECRET ||
  process.env.PAGE_PASSWORD ||
  '017166@AB';

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36';

function b64url(value) {
  return Buffer.from(value).toString('base64url');
}

function mac(value) {
  return crypto.createHmac('sha256', SECRET).update(value).digest('base64url').slice(0, 32);
}

export function signTarget({ url, ua = '', ref = '' }) {
  const payload = b64url(JSON.stringify({ u: url, a: ua || '', r: ref || '' }));
  return `${payload}.${mac(payload)}`;
}

export function readTarget(token) {
  const [payload, signature] = String(token || '').split('.');
  if (!payload || !signature) return null;
  const expected = mac(payload);
  if (signature.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data?.u) return null;
    return { url: data.u, ua: data.a || '', ref: data.r || '' };
  } catch {
    return null;
  }
}

/** Absolute stream URL -> same-origin proxied path. */
export function proxify(url, { ua = '', ref = '' } = {}) {
  if (!url) return '';
  return `/api/stream/${signTarget({ url, ua, ref })}`;
}

export function defaultUserAgent() {
  return DEFAULT_UA;
}

/** Block obvious SSRF targets (the token is signed, this is belt and braces). */
export function isSafeRemoteUrl(raw) {
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(parsed.protocol)) return false;
  const host = parsed.hostname.toLowerCase();
  if (!host) return false;
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const [a, b] = host.split('.').map(Number);
    if (a === 10 || a === 127 || a === 0) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
  }
  if (host === '::1' || host.startsWith('[')) return false;
  return true;
}

export function isPlaylist(contentType, url) {
  const type = String(contentType || '').toLowerCase();
  if (type.includes('mpegurl') || type.includes('m3u')) return true;
  return /\.m3u8?(\?|$)/i.test(String(url || ''));
}

export function isDashManifest(contentType, url) {
  const type = String(contentType || '').toLowerCase();
  if (type.includes('dash+xml')) return true;
  return /\.mpd(\?|$)/i.test(String(url || ''));
}

function absolutize(base, uri) {
  try {
    return new URL(uri, base).toString();
  } catch {
    return uri;
  }
}

/** Rewrite every child URI (variant, segment, key, init) through the proxy. */
export function rewritePlaylist(text, baseUrl, { ua = '', ref = '' } = {}) {
  return String(text)
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_match, uri) => {
          if (/^data:/i.test(uri)) return `URI="${uri}"`;
          return `URI="${proxify(absolutize(baseUrl, uri), { ua, ref })}"`;
        });
      }
      return proxify(absolutize(baseUrl, trimmed), { ua, ref });
    })
    .join('\n');
}

/** Give relative DASH manifests a proxied BaseURL so segments stay same-origin. */
export function rewriteDashManifest(text, manifestUrl, { ua = '', ref = '' } = {}) {
  const source = String(text || '');
  if (/<BaseURL[\s>]/i.test(source)) return source;
  const directory = new URL('.', manifestUrl).toString();
  const base = proxify(directory, { ua, ref });
  return source.replace(/(<MPD\b[^>]*>)/i, `$1<BaseURL>${base}</BaseURL>`);
}
