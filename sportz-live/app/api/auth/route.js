import { NextResponse } from 'next/server';
import { AUTH_COOKIE, checkPassword, cookieOptions, createToken } from '@/lib/auth.mjs';

export const dynamic = 'force-dynamic';

function safeNext(value) {
  const next = String(value || '/');
  return next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

export async function POST(request) {
  let password = '';
  let next = '/';

  const type = request.headers.get('content-type') || '';
  if (type.includes('application/json')) {
    const body = await request.json().catch(() => ({}));
    password = body.password;
    next = body.next || '/';
  } else {
    const form = await request.formData();
    password = form.get('password');
    next = form.get('next') || '/';
  }

  if (!checkPassword(password)) {
    return NextResponse.redirect(new URL(`/login?error=1&next=${encodeURIComponent(safeNext(next))}`, request.url), 303);
  }

  const response = NextResponse.redirect(new URL(safeNext(next), request.url), 303);
  response.cookies.set(AUTH_COOKIE, createToken(), cookieOptions());
  return response;
}

export async function GET(request) {
  // /api/auth?logout=1 clears the session
  const url = new URL(request.url);
  if (url.searchParams.get('logout') === '1') {
    const response = NextResponse.redirect(new URL('/login?bye=1', request.url), 303);
    response.cookies.set(AUTH_COOKIE, '', { ...cookieOptions(), maxAge: 0 });
    return response;
  }
  return NextResponse.json({ ok: true, authenticated: true });
}
