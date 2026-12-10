import { BongoError } from "./bongo.mjs";
import { safeUrl } from "./sources.mjs";
import { authenticatedHamyraFetch } from "./hamyra-auth.mjs";

export function streamingQuery(params) {
  const slug = params.get("slug") || "";
  if (!/^[a-z0-9][a-z0-9-]{0,159}$/.test(slug))
    throw new BongoError(
      "INVALID_QUERY",
      "slug must be a lowercase title slug (letters, numbers and hyphens; max 160 characters).",
      400,
    );
  const all = params.get("all_seasons") ?? "1";
  if (!["0", "1"].includes(all))
    throw new BongoError("INVALID_QUERY", "all_seasons must be 0 or 1.", 400);
  return { slug, allSeasons: all === "1" };
}

// Strip authentication fields and exact auth-token echoes before exposing provider JSON.
export function sanitizeStreamingData(
  value,
  token,
  depth = 0,
  budget = { nodes: 0 },
) {
  if (depth > 24 || ++budget.nodes > 50000)
    throw new BongoError(
      "INVALID_UPSTREAM_RESPONSE",
      "Streaming provider response is too complex.",
      502,
    );
  if (typeof value === "string")
    return value
      .split(token)
      .join("[redacted]")
      .split(encodeURIComponent(token))
      .join("[redacted]");
  if (Array.isArray(value))
    return value.map((v) => sanitizeStreamingData(v, token, depth + 1, budget));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(
          ([key]) =>
            !/(?:token|authorization|cookie|secret|password|headers)/i.test(
              key,
            ),
        )
        .map(([key, v]) => [
          key,
          sanitizeStreamingData(v, token, depth + 1, budget),
        ]),
    );
  return value;
}

// Preserve the actual provider structure in `data`; extraction is best-effort, not an invented schema.
export function extractStreamingLinks(data) {
  const links = [];
  const seen = new Set();
  function visit(value, path, context, depth = 0) {
    if (depth > 24 || links.length >= 1000) return;
    if (typeof value === "string") {
      const url = safeUrl(value);
      if (!url || url.includes("[redacted]") || url.includes("%5Bredacted%5D"))
        return;
      const hint = path.join(".");
      if (
        /(?:poster|image|thumbnail|backdrop|logo|subtitle|caption|trailer|homepage)/i.test(
          hint,
        ) ||
        /\.(?:png|jpe?g|webp|gif|svg|vtt|srt)(?:\?|$)/i.test(url)
      )
        return;
      let kind = /\.m3u8(?:\?|$)/i.test(url)
        ? "hls"
        : /\.(?:mp4|webm|m4v)(?:\?|$)/i.test(url)
          ? "video"
          : null;
      if (
        !kind &&
        /(?:download|\.mkv(?:\?|$)|\.zip(?:\?|$))/i.test(hint + " " + url)
      )
        kind = "download";
      if (!kind && /(?:embed|player|iframe)/i.test(hint + " " + url))
        kind = "embed";
      if (!kind && /(?:stream|source|server|file|link|url)/i.test(hint))
        kind = "external";
      if (!kind || seen.has(url)) return;
      seen.add(url);
      links.push({
        id: `link-${links.length + 1}`,
        url,
        kind,
        label: context.label || `Source ${links.length + 1}`,
        season: context.season ?? null,
        episode: context.episode ?? null,
        path: hint,
      });
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((v, i) =>
        visit(v, [...path, String(i)], context, depth + 1),
      );
      return;
    }
    if (!value || typeof value !== "object") return;
    const n = (x) =>
      Number.isInteger(Number(x)) && Number(x) > 0 && Number(x) < 10000
        ? Number(x)
        : undefined;
    const next = { ...context };
    const season = n(value.season_number ?? value.seasonNumber ?? value.season);
    const episode = n(
      value.episode_number ?? value.episodeNumber ?? value.episode,
    );
    if (season !== undefined) next.season = season;
    if (episode !== undefined) next.episode = episode;
    const label = value.label ?? value.name ?? value.title ?? value.quality;
    if (typeof label === "string" && label.trim())
      next.label = label.slice(0, 180);
    for (const [key, v] of Object.entries(value))
      visit(v, [...path, key], next, depth + 1);
  }
  visit(data, [], {});
  return links;
}

export async function getStreamingTitle({ slug, allSeasons }) {
  const url = new URL("https://edge.hamyra.xyz/mlbd/by-slug");
  url.searchParams.set("slug", slug);
  url.searchParams.set("all_seasons", allSeasons ? "1" : "0");
  const { response, token } = await authenticatedHamyraFetch(url.href);
  if (response.status === 404)
    throw new BongoError(
      "TITLE_NOT_FOUND",
      "The provider could not find this title slug. Try its exact canonical slug.",
      404,
    );
  if ([401, 403].includes(response.status))
    throw new BongoError(
      "UPSTREAM_AUTH_FAILED",
      "The provider rejected server-side authentication. Verify the provider authentication method.",
      502,
    );
  if (response.status === 429)
    throw new BongoError(
      "UPSTREAM_RATE_LIMITED",
      "The streaming provider is busy. Try again in a minute.",
      503,
    );
  if (!response.ok)
    throw new BongoError(
      "UPSTREAM_UNAVAILABLE",
      `The streaming provider returned HTTP ${response.status}.`,
      502,
    );
  let raw;
  try {
    const text = await response.text();
    if (text.length > 5_000_000) throw Error();
    raw = JSON.parse(text);
  } catch {
    throw new BongoError(
      "INVALID_UPSTREAM_RESPONSE",
      "The streaming provider did not return supported JSON.",
      502,
    );
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new BongoError(
      "INVALID_UPSTREAM_RESPONSE",
      "The streaming provider returned an unsupported JSON structure.",
      502,
    );
  if (raw.ok === false || raw.success === false)
    throw new BongoError(
      "UPSTREAM_LOOKUP_FAILED",
      "The streaming provider did not resolve this slug. Verify the canonical title slug.",
      502,
    );
  const data = sanitizeStreamingData(raw, token);
  const streams = extractStreamingLinks(data);
  const title =
    [
      data.title,
      data.name,
      data.data?.title,
      data.data?.name,
      data.result?.title,
    ].find((v) => typeof v === "string" && v.trim()) || slug;
  return {
    ok: true,
    provider: "Hamyra · MLBD",
    slug,
    title,
    allSeasons,
    streams,
    count: streams.length,
    verified: false,
    data,
    source: { url: url.href },
    notice:
      "Only HTTPS links actually present in provider JSON are listed. Media playback, rights and availability are not verified. The token endpoint token is never returned.",
  };
}
