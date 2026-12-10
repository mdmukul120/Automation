# NetOut — a world worth watching

Independent rebuild of the user-supplied `index.html` from https://netout.pages.dev/.
The existing sports automation, MediaHub, and Expose Hub are unchanged.

## Run

Requires Node.js 22+.

```sh
cd netout
npm ci
npm run dev # binds 0.0.0.0:3000
npm test
npm run build
npm start
```

## Included

- Responsive cinema interface with self-hosted DM Sans and Barlow Condensed fonts.
- All 12 collection feeds referenced by the supplied HTML plus its latest-updates feed.
- 439 unique movie/TV titles at initial import (451 collection entries, including overlaps).
- Movies, shows, anime, new releases, collection filtering, title search, sorting and pagination.
- Title details, cast, genres, trailers and episode lists when the metadata provider is available.
- Multiple third-party player choices, manually selected before any iframe loads.
- Native MP4/HLS playback (HLS.js where needed) with visible source-error handling.
- Player iframes have no `sandbox` attribute, as requested. Third-party players may open popups or redirect the page. The application itself includes none of the original ad scripts, trackers, geo-IP collection, or pop-under code.
- Per-profile My List and recently watched items in localStorage; five profiles maximum.
- Shareable `/title/movie/1726` and `/watch/tv/13916` routes.
- Read-only cross-origin JSON API, validation, cache headers and OpenAPI 3.1 docs.

## API

Base URL: `https://<deployment>/api/v1` — no API key required.

| Endpoint | Purpose |
| --- | --- |
| `/health` | Build version, item count, snapshot timestamp |
| `/home` | Hero title and collection previews |
| `/sections` | Collections, counts and query endpoints |
| `/catalog` or `/search` | q, type (movie/tv), section, sort (title/year), page, limit |
| `/titles/:type/:id` | Catalog item plus extended metadata |
| `/titles/tv/:id/seasons/:season` | Season episodes |
| `/streams/:type/:id?season=1&episode=1` | Original site's player URL patterns and optional resolved HTTPS source |
| `/links/:type/:id` | Images, application/API URLs, collections, player links |
| `/openapi.json` | API specification |

```js
const res = await fetch('https://YOUR_DEPLOYMENT/api/v1/catalog?section=anime&limit=12');
if (!res.ok) throw new Error(`HTTP ${res.status}`);
const { results, total, updatedAt } = await res.json();
```

Responses support `Access-Control-Allow-Origin: *`; OPTIONS is supported. POST and other
write methods are not implemented. Validation failures return 400; unknown routes return 404;
unavailable episode metadata returns 502. Known snapshot titles degrade gracefully when metadata fails.

## Refresh source data

```sh
npm run sync
# Or use the authenticated gh CLI in the coding environment:
SYNC_USE_GH=1 npm run sync
```

The sync reads only the fixed allowlisted repositories/paths in `lib/sources.mjs`, normalizes
IDs and HTTPS images, and preserves the last successful collection if one source fails. A partial
failure exits nonzero so CI does not publish an incomplete refresh. All-source failure leaves the
snapshot untouched. No arbitrary URL proxy is exposed.

Catalogs: `Watchout2025/RPM-Title-Fixer` (12 JSON feeds); latest feed and optional media keys:
`Watchout2025/api`. Sources remain third-party dependencies and can change or disappear.

Set optional server-only `TMDB_READ_TOKEN` in Vercel to use the official TMDB API for extended
metadata. Otherwise the original HTML's `db.hls.lol` metadata provider and Cinewave fallback are used. The local catalog,
search, collection browsing, and lists work without either metadata provider.

## Vercel and GitHub

- Application directory: `netout`.
- Vercel project: `netout-rebuilt` (`prj_3afGEu9Q89803R1XMpjNIBEw0RvB`).
- Linked repository: `mdmukul120/Automation`.
- Application branch: `arena/39995ab4-automation`.
- Framework: Next.js; install `npm ci`; build `npm run build`.

**Automatic deployment needs one account-side setting.** The Vercel project currently reports
`gitProviderOptions.createDeployments = disabled`. The available connector cannot change that field,
and this session's GitHub integration cannot manage Actions secrets (HTTP 403).

Either enable Vercel Git deployments for the project and configure the desired production branch
in the Vercel dashboard, **or** add a `VERCEL_TOKEN` repository Actions secret yourself using GitHub's
secure settings (never put it in chat or source code). The included `.github/workflows/netout.yml`
then tests/builds on application-branch pushes and requests a production deployment for that commit.
Without that secret, it explicitly warns and skips the deployment rather than claiming success.
The workflow requests a build; Vercel's deployment dashboard records final READY/ERROR status.

Manual workflow runs refresh all collections first. The daily schedule becomes active only after
the workflow exists on GitHub's default branch; scheduled/manual runs explicitly check out and
update the application branch, not any other branch. No other workflow or existing site is changed.

## Important scope and limitations

This is a fresh implementation of the main movie/series browsing and player flows, **not a claim of
100% behavior parity** with the 518 KB source page. Live-TV/JioTV authentication and EPG, games,
external issue-report uploads, original geo-dependent RPM workers, DRM/unlock flows and bulk
extraction of every possible nested media URL are not implemented. Player links are provided using
the original page's fixed URL patterns, not guaranteed or verified playback URLs.

The original third-party source file can contain a URL or an opaque file code. Only valid absolute
HTTPS URLs are exposed as additional resolved sources; opaque codes are deliberately not guessed.
The API returns `verified: false`. Third-party players may contain ads, open popups or redirect the page,
be unavailable in a region, require provider authorization, or have no media for a requested ID.
This app does not host, download, bypass protection on, or relicense media. Use content and artwork
only where authorized. Poster images remain externally hosted; blocked providers show a title fallback.

Profiles and watch history are local to this browser, not cloud accounts. Recently watched means
opened in the player; arbitrary external iframes do not provide reliable playback-time telemetry,
so exact timestamp resume is not represented as supported.

## Verification

`npm test` covers snapshot integrity, de-duplication, search/filter/pagination, safe normalization,
CORS, health, sections, home, OpenAPI, and error responses. `npm run build` verifies production output.
Headless browser checks were also run against the production server for search, detail navigation,
list persistence, profile isolation, opt-in player iframe loading, documentation, mobile overflow,
and uncaught JavaScript errors. External provider playback is not end-to-end verified.

## Published website

Production: https://netout-rebuilt.vercel.app/
API documentation: https://netout-rebuilt.vercel.app/docs
Health: https://netout-rebuilt.vercel.app/api/v1/health

## Bongo / Hamyra MLBD integration

- Browse `/bongo?page=1` or call `/api/v1/bongo?page=1`.
- Compatibility listing URL: `/api/v1/mlbd/category?slug=bongo&kind=ott&page=1`.
- Source listing: `https://api.hamyra.xyz/mlbd/category?slug=bongo&kind=ott&page=1`.
- Authenticated streaming lookup: `/api/v1/mlbd/by-slug?slug=bachelor-point&all_seasons=1`.
- Player: `/bongo/watch/bachelor-point`.
- Auth health: `/api/v1/mlbd/status` (returns token availability only, never the token).

The listing preserves source IDs, title, year, movie/series kind, language, quality/edition fields,
poster, and rating, adding `movie`/`tv` type and `mlbd-`-namespaced keys. It returns `results`, `page`,
`totalPages`, `count`, `hasNextPage`, `next`, and `previous`; no exact total is invented from page counts.
It is a separate live source, not imported into the TMDB-ID snapshot. The sample source reported
11 pages and 30 entries on page one when inspected, but counts remain provider-controlled.
Listings are cached for five minutes, use HTTPS-only posters, and support CORS and OPTIONS.

### Authentication and streaming

The fixed token issuer is `https://edge.hamyra.xyz/auth/token`. Token retrieval is server-side, with
`cache: no-store`, redirect rejection and a timeout. Default behavior is GET, with bodyless POST
fallback only for HTTP 405. The parser supports `token`, `access_token`, `accessToken`, a nested
`data`/`result` object, or a plain token string. Supported authentication header choices are listed
in `.env.example`; default is `Authorization: Bearer <token>`. These are configurable integration
assumptions, not a claim that the provider's authentication contract was independently verified.
No user credentials are guessed, submitted, or persisted. No public token proxy is exposed.

Tokens are kept only in server memory for at most about a minute, shortened by expiry hints.
Concurrent token requests are coalesced. A streaming 401/403 triggers one token refresh and one retry.
Authentication is sent only to the exact `https://edge.hamyra.xyz/mlbd/by-slug` endpoint, never to
user-controlled hosts or redirect targets. Token values, cookies, authorization fields and token
header objects are removed from the JSON returned to clients; exact token echoes are redacted.

Streaming output preserves sanitized provider JSON in `data` and extracts recognized HTTPS source
links into `streams` with `kind`, `label`, and any explicit season/episode context. This is best-effort
structure-independent extraction; unexpected schemas can yield zero recognized links rather than
invented media. Direct HLS/MP4 sources use the native/HLS.js player; recognized embeds load in an
unsandboxed iframe only after selection, as previously requested. Unknown/download URLs are external
links, not automatically embedded. Links requiring special headers, DRM, authorization or provider
restrictions are not bypassed. `verified: false` is always returned; source URLs do not prove playback.

Category `mKs_…` IDs are not canonical streaming slugs. `streamingSlugCandidate` is derived from the
listing title and explicitly marked `streamingSlugVerified: false`; `streams` and `watch` provide
lookup URLs for the candidate. The user's sample established `bachelor-point` as a desired lookup,
not mappings for every other title. The player has a manual canonical-slug field for corrections.

### Errors and scope

Listing pages accept integers 1–1000. Slug lookup accepts lowercase ASCII letters/numbers/hyphens
(up to 160 characters), and `all_seasons` accepts `0` or `1`. All hosts and paths are fixed; there is
no arbitrary URL proxy. Category failures do not affect the existing TMDB catalog or player.

Structured errors distinguish invalid input (400), provider-reported missing titles/pages (404),
provider/auth/schema problems (502), rate limits (503 with Retry-After: 60), and timeouts (504).
Errors and stream/auth status responses are not cached publicly. No authentication response body,
secret or upstream stack trace is included in errors. `/mlbd/status` confirms token acquisition only,
not title resolution, link availability or complete playback.

Provider health at `/api/v1/mlbd/status` always returns HTTP 200 with explicit `ok` and
`tokenAvailable` booleans and a sanitized error when unavailable. This keeps provider diagnostics
readable without exposing a token. Actual streaming failures retain 4xx/5xx HTTP statuses.
