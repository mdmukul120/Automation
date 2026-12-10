import { NextResponse } from 'next/server';
import { AUTH_COOKIE, verifyToken } from './lib/auth.mjs';

/**
 * Password gate for the whole app.
 * Public: the login screen, the auth endpoint, the logo proxy, robots/sitemap.
 * Everything else (pages, JSON APIs, stream proxy) needs the signed cookie,
 * so the player and the API stay private together with the page.
 */
const PUBLIC_PATHS = [
  /^\/login$/,
  /^\/api\/auth$/,
  /^\/api\/img$/,
  /^\/api\/playlist$/,
  /^\/api\/stream(\/.*)?$/,
  /^\/sportz\.m3u8?$/,
  /^\/robots\.txt$/,
  /^\/sitemap\.xml$/,
  /^\/icon\.svg$/,
];

export function proxy(request) {
  const { pathname, search } = request.nextUrl;

  if (PUBLIC_PATHS.some((pattern) => pattern.test(pathname))) {
    return NextResponse.next();
  }

  const token = request.cookies.get(AUTH_COOKIE)?.value;
  if (verifyToken(token)) {
    // Private pages must never land in a shared/CDN cache: a cached copy would
    // be handed out before this gate runs, i.e. to visitors without the password.
    const response = NextResponse.next();
    response.headers.set('cache-control', 'private, no-store, max-age=0');
    return response;
  }

  if (pathname.startsWith('/api/')) {
    return NextResponse.json(
      { ok: false, error: 'auth-required', message: 'এই API দেখতে পেজের পাসওয়ার্ড দিয়ে লগইন করুন।' },
      { status: 401, headers: { 'cache-control': 'no-store' } }
    );
  }

  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = `?next=${encodeURIComponent(pathname + (search || ''))}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
