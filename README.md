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

## 4. NetOut — rebuilt cinema website & reusable API → `netout/`

A separate Next.js application based on the supplied NetOut HTML: 13 imported collections,
search/filtering, movie/series detail views, player-source selection, browser-local profiles,
My List, and a CORS-enabled JSON API with OpenAPI documentation at `/docs`.

```bash
cd netout
npm ci
npm run dev
npm test
npm run build
```

Setup, source limitations and automatic deployment prerequisites: [`netout/README.md`](netout/README.md).
