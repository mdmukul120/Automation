# Sportz Live — ad-free match hub

A server-rendered Next.js rebuild of the `sportz` page: same black/pink/purple design, but with
**zero ad slots, zero pop-ups, zero unlock timers**, and data assembled from every public JSON feed.

```bash
cd sportz-live
npm install
npm run dev      # http://localhost:3100
npm run build
```

## Data sources (all read server-side, merged + de-duplicated)

| Key | Endpoint | What it adds |
| --- | --- | --- |
| `sports-json` | `Sports_data.json` (sm-monirulislam) | matches, teams, logos, `streams[]` with `user_agent` / `referer` / `kid` / `key` |
| `admin-api` | `admin.tollymad73.workers.dev/api/matches` | the worker's KV snapshot: fresher servers, `isLive` / `isHot` / `isFinished`, `startTime` |
| `fallback` | `data/fallback.json` (bundled) | used only when both live feeds fail, so the page is never empty |

Both feeds are BD-time (`DD/MM/YYYY`); times are parsed to ISO and rendered in `Asia/Dhaka`.
Override the endpoints with `SPORTS_JSON_URL` / `MATCHES_API_URL` if they move.

## Problems of the old page that are fixed here

1. **Lost streams** — the old M3U parser read the line *after* `#EXTINF`, which is usually
   `#EXTVLCOPT:` / `#KODIPROP:`, so 36 of 38 entries ended up with an empty `stream_url`.
   Here servers come from the JSON (`servers[]` / `streams[]`) and are merged per URL.
2. **Dropped DRM & headers** — `kid`, `key`, `userAgent`, `referer`, `drmType` are kept and used by the
   player (ClearKey via dash.js) and exported by `/api/playlist.m3u`.
3. **Stale stream URLs** — URLs are merged from both feeds; the richer/newer record wins.
4. **Blank / broken team logos** — every logo goes through `/api/img`, an allow-listed proxy that
   answers with a generated initials badge instead of a broken image.
5. **Single point of failure** — two feeds + bundled snapshot; a failure only shows a small notice.
6. **Client-only rendering (weak SEO)** — the page is rendered on the server, each match has its own
   `/watch/<slug>` page with metadata + `SportsEvent` JSON-LD, plus `/sitemap.xml` and `/robots.txt`.
7. **Ads everywhere** — none. There is no ad SDK, no ad slot, no popunder, no redirect.

## API

| Route | Description |
| --- | --- |
| `/api/matches` | merged list (`?full=1` includes servers, `?status=live`, `?sport=Cricket`, `?q=...`) |
| `/api/matches/<slug>` | one match with every server |
| `/api/playlist.m3u` | M3U export with `#EXTVLCOPT` UA/referer + `#KODIPROP` ClearKey (`?status=live`) |
| `/api/img?url=&label=` | logo proxy + initials fallback |

## Refresh snapshot

```bash
node scripts/build-fallback.mjs              # fetch + rewrite data/fallback.json
node scripts/build-fallback.mjs ./file.json  # or from a local file
```
