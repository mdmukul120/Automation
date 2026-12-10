// Server-only authentication. Never import this module into a client component.
import { BongoError } from "./bongo.mjs";
const TOKEN_URL = "https://edge.hamyra.xyz/auth/token";
let cached = null;
let pending = null;

export function clearHamyraTokenCache() {
  cached = null;
  pending = null;
}

export function authHeaders(token) {
  const header = (
    process.env.HAMYRA_AUTH_HEADER || "authorization"
  ).toLowerCase();
  if (
    !["authorization", "x-api-key", "x-auth-token", "x-access-token"].includes(
      header,
    )
  )
    throw new BongoError(
      "AUTH_CONFIGURATION_ERROR",
      "The server authentication header configuration is invalid.",
      502,
    );
  return { [header]: header === "authorization" ? `Bearer ${token}` : token };
}

function parseToken(body) {
  const containers = [body, body?.data, body?.result];
  for (const value of containers) {
    const token =
      typeof value === "string"
        ? value
        : value?.token || value?.access_token || value?.accessToken;
    if (
      typeof token === "string" &&
      token.length >= 8 &&
      token.length <= 16384 &&
      /^[\x21-\x7e]+$/.test(token) &&
      !/[<>"\\]/.test(token)
    )
      return { token, details: typeof value === "object" ? value : body };
  }
  throw new BongoError(
    "AUTH_TOKEN_INVALID",
    "The token endpoint did not return a supported token response. Authentication details must be verified with the provider.",
    502,
  );
}

async function requestToken() {
  const method = process.env.HAMYRA_TOKEN_METHOD || "GET";
  if (!["GET", "POST"].includes(method))
    throw new BongoError(
      "AUTH_CONFIGURATION_ERROR",
      "HAMYRA_TOKEN_METHOD must be GET or POST.",
      502,
    );
  let response;
  try {
    const options = {
      method,
      headers: { Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    };
    response = await fetch(TOKEN_URL, options);
    // Some public token issuers are POST-only. Never send a request body or user credentials.
    if (response.status === 405 && method === "GET")
      response = await fetch(TOKEN_URL, {
        ...options,
        method: "POST",
        signal: AbortSignal.timeout(10000),
      });
  } catch (error) {
    throw new BongoError(
      ["TimeoutError", "AbortError"].includes(error?.name)
        ? "AUTH_TOKEN_TIMEOUT"
        : "AUTH_TOKEN_UNAVAILABLE",
      "The streaming token endpoint is temporarily unavailable.",
      ["TimeoutError", "AbortError"].includes(error?.name) ? 504 : 502,
    );
  }
  if (!response.ok)
    throw new BongoError(
      "AUTH_TOKEN_UNAVAILABLE",
      `The streaming token endpoint returned HTTP ${response.status}.`,
      response.status === 429 ? 503 : 502,
    );
  let body;
  try {
    const text = await response.text();
    if (text.length > 64000) throw Error();
    try {
      body = JSON.parse(text);
    } catch {
      body = text.trim();
    }
  } catch {
    throw new BongoError(
      "AUTH_TOKEN_INVALID",
      "Unable to read the streaming token response.",
      502,
    );
  }
  const { token, details } = parseToken(body);
  // Treat expiration values only as cache hints, not as a claim of JWT verification.
  let ttl = 60;
  const expiresIn = Number(
    details?.expires_in ??
      details?.expiresIn ??
      body?.expires_in ??
      body?.expiresIn,
  );
  if (Number.isFinite(expiresIn) && expiresIn >= 0)
    ttl = Math.min(ttl, expiresIn);
  const rawExpiry =
    details?.expires_at ??
    details?.expiresAt ??
    body?.expires_at ??
    body?.expiresAt;
  if (rawExpiry) {
    const numeric = Number(rawExpiry);
    const expiry = Number.isFinite(numeric)
      ? numeric < 1e12
        ? numeric * 1000
        : numeric
      : Date.parse(rawExpiry);
    if (Number.isFinite(expiry))
      ttl = Math.min(ttl, (expiry - Date.now()) / 1000);
  }
  try {
    const jwt = JSON.parse(
      Buffer.from(token.split(".")[1], "base64url").toString(),
    );
    if (Number.isFinite(jwt.exp))
      ttl = Math.min(ttl, jwt.exp - Date.now() / 1000);
  } catch {}
  cached = { token, expiresAt: Date.now() + Math.max(0, ttl - 5) * 1000 };
  return token;
}

export async function getHamyraToken() {
  if (cached && cached.expiresAt > Date.now()) return cached.token;
  if (!pending)
    pending = requestToken().finally(() => {
      pending = null;
    });
  return pending;
}

export async function authenticatedHamyraFetch(url) {
  const parsed = new URL(url);
  if (
    parsed.origin !== "https://edge.hamyra.xyz" ||
    parsed.pathname !== "/mlbd/by-slug" ||
    parsed.username ||
    parsed.password
  )
    throw new BongoError(
      "INVALID_UPSTREAM_URL",
      "Only the fixed streaming provider endpoint is allowed.",
      400,
    );
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await getHamyraToken();
    let response;
    try {
      response = await fetch(parsed.href, {
        headers: { Accept: "application/json", ...authHeaders(token) },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      throw new BongoError(
        ["TimeoutError", "AbortError"].includes(error?.name)
          ? "UPSTREAM_TIMEOUT"
          : "UPSTREAM_UNAVAILABLE",
        "The streaming provider is temporarily unavailable.",
        ["TimeoutError", "AbortError"].includes(error?.name) ? 504 : 502,
      );
    }
    if ([401, 403].includes(response.status) && attempt === 0) {
      cached = null;
      continue;
    }
    return { response, token };
  }
}

export async function hamyraAuthStatus() {
  await getHamyraToken();
  return {
    ok: true,
    provider: "Hamyra edge",
    tokenAvailable: true,
    notice:
      "Token was obtained server-side. This does not verify title lookup or media playback.",
  };
}
