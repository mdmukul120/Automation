# Sportz Live — ad-free match hub

A server-rendered Next.js rebuild of the `sportz` page: same black/pink/purple design, but with
**zero ad slots, zero pop-ups, zero unlock timers**, and data assembled from every public JSON feed.

```bash
cd sportz-live
npm install
npm run dev      # http://localhost:3100
npm run build
```

## Access

The whole app is behind a password gate (`proxy.js`): pages, JSON APIs and the stream proxy all need the
signed `sl_auth` cookie. Login screen: `/login`, logout: `/api/auth?logout=1`.

- Password: `PAGE_PASSWORD` env var (default `017166@AB`)
- Cookie signing: `AUTH_SECRET` env var (defaults to the password)
- Playlist for VLC / Smart TV (no cookie): `/api/playlist?pw=<password>`
- Gated responses are sent with `cache-control: private, no-store`, so a page or JSON body cached while
  logged in can never be replayed to somebody who has not entered the password.

## Playback: everything plays

Every server URL is wrapped by the signed proxy (`/api/stream/<token>`), which fixes the three reasons a
stream usually refuses to play in a browser:

1. **referer / user-agent guards** — the origin's required `referer` + `user-agent` are stored inside the
   signed token and replayed on every request (including segments and AES keys).
2. **CORS** — playlists, DASH manifests, segments and keys are served from our own origin.
3. **mixed content** — `http://` streams are proxied over `https://`.

HLS playlists are rewritten line by line (`#EXT-X-KEY URI=`, variants, segments), DASH manifests get a
proxied `<BaseURL>`, ClearKey `kid:key` is passed to dash.js, plain `.mp4/.webm` streams through with Range
support. A `প্রক্সি ON/OFF` switch falls back to the raw URL, and Widevine/PlayReady servers are labelled as
external-player-only instead of failing silently.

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
   player (ClearKey via dash.js) and exported by `/api/playlist`.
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
| `/api/playlist` | M3U export with `#EXTVLCOPT` UA/referer + `#KODIPROP` ClearKey (`?status=live`) |
| `/api/img?url=&label=` | logo proxy + initials fallback |
| `/api/stream/<token>` | signed stream proxy (HLS rewrite, DASH BaseURL, binary passthrough) |
| `/api/auth` | `POST` password login, `GET ?logout=1` logout |

## Refresh snapshot

```bash
node scripts/build-fallback.mjs              # fetch + rewrite data/fallback.json
node scripts/build-fallback.mjs ./file.json  # or from a local file
```
