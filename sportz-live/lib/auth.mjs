import crypto from 'node:crypto';

/** Shared page password (override with PAGE_PASSWORD in Vercel). */
export const PAGE_PASSWORD = process.env.PAGE_PASSWORD || '017166@AB';

/** Secret used to sign the session cookie (falls back to the password). */
const AUTH_SECRET = process.env.AUTH_SECRET || PAGE_PASSWORD;

export const AUTH_COOKIE = 'sl_auth';
export const SESSION_DAYS = 30;

function sign(value) {
  return crypto.createHmac('sha256', AUTH_SECRET).update(value).digest('base64url').slice(0, 40);
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

/** Constant-time password check. */
export function checkPassword(input) {
  return safeEqual(String(input ?? '').trim(), PAGE_PASSWORD);
}

/** `${expiresAtMs}.${hmac}` — stateless, so the proxy edge needs no storage. */
export function createToken(now = Date.now()) {
  const expires = now + SESSION_DAYS * 24 * 60 * 60 * 1000;
  return `${expires}.${sign(String(expires))}`;
}

export function verifyToken(token, now = Date.now()) {
  if (!token) return false;
  const [expires, mac] = String(token).split('.');
  if (!expires || !mac) return false;
  if (!safeEqual(mac, sign(expires))) return false;
  const expiresAt = Number(expires);
  return Number.isFinite(expiresAt) && expiresAt > now;
}

export function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  };
}
