# Automation

Two independent automations live in this repository.

## 1. Sports posters → `playlist.json`
`main.py` + `.github/workflows/main.yml` render match posters into `bing_posters/` and publish `playlist.json` (daily cron).

## 2. MediaHub — section wise crawler, API and dashboard → `media-hub/`
Walks your own site section by section (listing pages → detail pages), extracts posters and classifies every
download / stream / subtitle / torrent link, then serves it as a per-section API plus a web dashboard, refreshed by
Vercel cron and GitHub Actions.

```bash
cd media-hub
cp .env.example .env.local   # set SITE_BASE_URL
npm install
npm run crawl                # crawl everything into ./data
npm run dev                  # dashboard on http://localhost:3000
npm test                     # offline end-to-end test
```

API after deploy: `/api/index`, `/api/section/<slug>`, `/api/item/<id>`, `/api/links`, `/api/all`, `/api/search`,
`/api/stats`, `/api/crawl`, `/api/img`.

Full documentation: [`media-hub/README.md`](media-hub/README.md).

## 3. Expose Hub — ad-free, auto-syncing link hub → `expose-hub/`
Next.js (App Router) + Supabase + Vercel. A fast hub for your own links and videos with **no ad networks,
no pop-ups and no unlock timers**, a password-protected dashboard at `/admin`, and three layers of automatic
refresh (ISR every 10 minutes, 60-second client polling, and `POST /api/sync` for cron / webhooks).

```bash
cd expose-hub
cp .env.example .env.local     # SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (optional: demo data without them)
npm install && npm run dev     # http://localhost:3000
```

Live: <https://expose-hub-live.vercel.app> · Database schema: `expose-hub/supabase/schema.sql`

Full documentation: [`expose-hub/README.md`](expose-hub/README.md).

## 4. Sportz Live — ad-free match hub → `sportz-live/`
Next.js app that rebuilds the `sportz` page with **no ads, no pop-ups, no unlock timers**. It reads both public
JSON feeds (`Sports_data.json` + the admin worker `/api/matches`), merges and de-duplicates them, keeps every
server's `userAgent` / `referer` / ClearKey `kid:key`, and renders server-side (SEO + fast first paint).

```bash
cd sportz-live
npm install && npm run dev     # http://localhost:3100
```

Password-protected (default `017166@AB`, override with `PAGE_PASSWORD`). Every stream is replayed through a
signed proxy that restores the upstream user-agent/referer and strips CORS/mixed-content problems, so HLS, DASH
(ClearKey) and plain files all play in the page.

API: `/api/matches` (JSON), `/api/matches/<slug>`, `/api/playlist` (VLC / TV export, `?pw=`), `/api/img` (logo
proxy with initials fallback), `/api/stream/<token>` (signed stream proxy), `/api/auth` (login/logout). Full documentation: [`sportz-live/README.md`](sportz-live/README.md).
