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
