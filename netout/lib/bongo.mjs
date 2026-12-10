import { safeUrl } from "./sources.mjs";

export class BongoError extends Error {
  constructor(code, message, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function bongoPage(params) {
  const raw = params.get("page") ?? "1";
  if (!/^[1-9]\d{0,3}$/.test(raw) || Number(raw) > 1000)
    throw new BongoError(
      "INVALID_QUERY",
      "page must be an integer from 1 to 1000",
      400,
    );
  if (
    (params.has("slug") && params.get("slug") !== "bongo") ||
    (params.has("kind") && params.get("kind") !== "ott")
  )
    throw new BongoError(
      "INVALID_QUERY",
      "Only slug=bongo and kind=ott are supported",
      400,
    );
  return Number(raw);
}

function invalidResponse() {
  return new BongoError(
    "INVALID_UPSTREAM_RESPONSE",
    "The Bongo provider returned an invalid response. Try again later.",
    502,
  );
}

export function streamingSlugCandidate(title) {
  if (typeof title !== "string") return null;
  const slug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s*\(\d{4}\)\s*$/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return /^[a-z0-9][a-z0-9-]{0,159}$/.test(slug) ? slug : null;
}

export function normalizeBongoItem(item) {
  if (
    !item ||
    typeof item.slug !== "string" ||
    !/^[a-zA-Z0-9_-]{1,160}$/.test(item.slug) ||
    typeof item.title !== "string" ||
    !item.title.trim() ||
    !["movie", "series"].includes(item.kind)
  )
    throw invalidResponse();
  const text = (value) =>
    typeof value === "string" ? value.slice(0, 500) : "";
  return {
    id: item.slug,
    key: `mlbd-${item.slug}`,
    provider: "mlbd",
    streamingSlugCandidate: streamingSlugCandidate(item.title),
    streamingSlugVerified: false,
    streams: streamingSlugCandidate(item.title)
      ? `/api/v1/mlbd/by-slug?slug=${encodeURIComponent(streamingSlugCandidate(item.title))}&all_seasons=1`
      : null,
    watch: streamingSlugCandidate(item.title)
      ? `/bongo/watch/${encodeURIComponent(streamingSlugCandidate(item.title))}`
      : null,
    slug: item.slug,
    kind: item.kind,
    type: item.kind === "series" ? "tv" : "movie",
    title: item.title.trim().slice(0, 300),
    year:
      Number.isInteger(Number(item.year)) &&
      Number(item.year) >= 1800 &&
      Number(item.year) <= 2200
        ? Number(item.year)
        : null,
    poster: safeUrl(item.poster),
    language: text(item.language),
    quality_tag: text(item.quality_tag),
    quality_badge: text(item.quality_badge),
    type_badge: text(item.type_badge),
    rating:
      typeof item.rating === "number" &&
      Number.isFinite(item.rating) &&
      item.rating >= 0 &&
      item.rating <= 10
        ? item.rating
        : null,
  };
}

export async function getBongoPage(page) {
  const url = new URL("https://api.hamyra.xyz/mlbd/category");
  url.searchParams.set("slug", "bongo");
  url.searchParams.set("kind", "ott");
  url.searchParams.set("page", String(page));
  let response;
  try {
    response = await fetch(url.href, {
      headers: { Accept: "application/json" },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(10000),
      redirect: "error",
    });
  } catch (error) {
    if (["TimeoutError", "AbortError"].includes(error?.name))
      throw new BongoError(
        "UPSTREAM_TIMEOUT",
        "The Bongo provider timed out. Try again later.",
        504,
      );
    throw new BongoError(
      "UPSTREAM_UNAVAILABLE",
      "The Bongo provider is temporarily unavailable.",
      502,
    );
  }
  if (response.status === 429)
    throw new BongoError(
      "UPSTREAM_RATE_LIMITED",
      "The Bongo provider is busy. Retry in a minute.",
      503,
    );
  if (!response.ok)
    throw new BongoError(
      "UPSTREAM_UNAVAILABLE",
      "The Bongo provider is temporarily unavailable.",
      502,
    );
  let raw;
  try {
    const text = await response.text();
    if (text.length > 2_000_000) throw invalidResponse();
    raw = JSON.parse(text);
  } catch {
    throw invalidResponse();
  }
  if (
    !raw ||
    raw.ok !== true ||
    raw.slug !== "bongo" ||
    raw.kind !== "ott" ||
    raw.page !== page ||
    !Number.isInteger(raw.total_pages) ||
    raw.total_pages < 0 ||
    raw.total_pages > 1000 ||
    !Array.isArray(raw.items) ||
    raw.items.length > 100 ||
    raw.count !== raw.items.length
  )
    throw invalidResponse();
  if (page > Math.max(1, raw.total_pages))
    throw new BongoError(
      "PAGE_NOT_FOUND",
      `This collection has ${raw.total_pages} pages.`,
      404,
    );
  const results = raw.items.map(normalizeBongoItem);
  return {
    ok: true,
    collection: { slug: "bongo", kind: "ott", title: "Bongo" },
    page,
    totalPages: raw.total_pages,
    count: results.length,
    hasNextPage: page < raw.total_pages,
    next: page < raw.total_pages ? `/api/v1/bongo?page=${page + 1}` : null,
    previous: page > 1 ? `/api/v1/bongo?page=${page - 1}` : null,
    results,
    source: { name: "Hamyra · MLBD", url: url.href },
    fetchedAt: new Date().toISOString(),
    notice:
      "Category listings contain no media URLs. Follow the streams endpoint to resolve a title-based slug candidate through authenticated Hamyra edge lookup. Candidate slugs are not verified mappings; MLBD IDs are not TMDB IDs.",
  };
}
