# MediaHub — section wise crawler, API and dashboard

A small self-hosted system that walks **your own site**, section by section, and turns it into:

* a clean JSON **API** — one endpoint per section, plus a combined endpoint,
* a **dashboard** to browse every item, poster and classified link,
* a **cron driven crawler** that keeps everything in sync (new items appear, changed items update, nothing already found is dropped).

It is built for the `chinfetcher`-style layout (nav sections → listing pages → detail pages with poster + download / stream links), but every selector is generic, so it works on most listing sites.

Two sources ship with it (`SOURCE`):

* **`archive`** (default in the deployed project) — Internet Archive collections such as `feature_films`,
  `classic_cartoons`, `film_noir`, `silent_films`, `SciFi_Horror`. Public-domain / openly licensed films with
  thumbnails, playable files, download links and subtitles straight from the official JSON API. No scraping, nothing
  to licence.
* **`html`** — a generic crawler for **your own** site (`SITE_BASE_URL`). Point it at a domain you own or are allowed
  to crawl; it honours `robots.txt`, sends an identifying user agent and rate limits itself.

> Never point the `html` source at a piracy site: mirroring those download links is illegal and gets projects
> suspended.

---

## 1. Quick start (local)

```bash
cd media-hub
cp .env.example .env.local      # SOURCE=archive by default
npm install
npm run crawl                   # fill ./data from Internet Archive
npm run dev                     # http://localhost:3000
npm test                        # offline end-to-end tests (html + archive fixtures)
```

Without Supabase the crawler writes `data/index.json` + `data/items/<section>.json`, and the app reads those files. That is enough for local use and for the GitHub Action, which commits the snapshot.

## 2. Deploy on Vercel (GitHub → Vercel)

1. Push this repository to GitHub (it is already in `mdmukul120/Automation`, folder `media-hub`).
2. In Vercel: **Add New → Project → import the repo**, set **Root Directory** to `media-hub`. Framework is detected as Next.js.
3. Add the environment variables (Project → Settings → Environment Variables):

| Variable | Required | Notes |
|---|---|---|
| `SOURCE` | yes | `archive` (Internet Archive) or `html` (your own site) |
| `SITE_BASE_URL` | for `html` | the site you crawl |
| `IA_COLLECTIONS` | no | comma separated archive.org collections |
| `ARCHIVE_ITEMS_PER_RUN` | no | items per collection per run (default 30) |
| `SUPABASE_URL` | recommended | storage for the deployed app |
| `SUPABASE_SERVICE_ROLE_KEY` | recommended | server only, never exposed |
| `CRAWL_SECRET` | yes | protects `/api/crawl` |
| `CRAWLER_MAX_PAGES` | no | pages per section per run (default 40) |
| `CRAWL_SECTIONS_PER_RUN` | no | sections advanced per cron call (default 1) |
| `IMAGE_HOSTS` | no | poster proxy allow list |

4. Create the tables: SQL editor → paste `supabase/schema.sql` → Run.
5. Deploy. `vercel.json` registers one daily cron (Hobby plans allow only one run per day):

```json
{ "crons": [{ "path": "/api/crawl", "schedule": "0 3 * * *" }] }
```

The frequent refresh comes from the GitHub Action below — every 2 hours it calls `POST /api/crawl` once per
section, so each section is re-crawled and new episodes / posts show up without waiting for the next day.

> On a Pro plan you can raise the cron frequency, e.g. `"schedule": "*/20 * * * *"`. Each `/api/crawl` call advances
> one section (cursor based) and stays well inside the 60s function limit, so a 20 minute schedule keeps every
> section fresh within a few hours even without GitHub Actions.

## 3. GitHub Actions (full crawl on a schedule)

`.github/workflows/media-hub-crawl.yml` runs every 2 hours and refreshes **every** section:

* variables: `MEDIAHUB_URL` (e.g. `https://media-hub.vercel.app`), `SITE_BASE_URL`, `CRAWLER_MAX_PAGES`
* secrets: `CRAWL_SECRET` (same value as in Vercel), optional `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`

When `MEDIAHUB_URL` + `CRAWL_SECRET` are set the workflow simply calls `POST /api/crawl` for each section on your
deployment, so production storage and the dashboard update directly. Without them it runs the crawler in the runner:
with Supabase secrets it writes to the database, otherwise it commits the JSON snapshot in `media-hub/data`.

You can trigger it manually with **Actions → MediaHub crawl → Run workflow** and pass a single section.

## 4. API

All endpoints are JSON, CORS is open, and each one can be used straight from an app, TV box or another server.

| Endpoint | What it returns |
|---|---|
| `GET /api/index` | sections, item counts, last crawl runs |
| `GET /api/index.json?full=1` | whole catalogue with all items inlined |
| `GET /api/section/<slug>` | every item of one section + its classified links |
| `GET /api/section/<slug>?kind=download` | only items having download links |
| `GET /api/section/<slug>?kind=stream` | only items having streaming links |
| `GET /api/section/<slug>?q=dark&with=links` | search inside a section |
| `GET /api/section/<slug>?format=m3u8` | M3U playlist of the section's streams |
| `GET /api/section/<slug>?format=txt` | plain text link list |
| `GET /api/item/<id>` | one item, links grouped by kind |
| `GET /api/links?kind=stream&limit=100` | flat link feed (all sections) |
| `GET /api/all?limit=50` | every section with its items |
| `GET /api/search?q=chosen` | search everywhere |
| `GET /api/stats` | totals + crawl history |
| `GET /api/crawl` | run a crawl slice now (needs `X-Crawl-Token`) |
| `GET /api/img?u=<url>` | poster proxy (allow list via `IMAGE_HOSTS`) |

Example item:

```json
{
  "id": "95a37630aafe8124",
  "section": "moviesmod",
  "title": "The Chosen (Season 1-6) Dual Audio 480p 720p 1080p",
  "url": "https://your-site.example/moviesmod/the-chosen",
  "poster": "https://your-site.example/wp-content/uploads/the-chosen.jpg",
  "quality": ["1080p", "720p", "480p"],
  "languages": ["Hindi", "English"],
  "season": 1,
  "episode": null,
  "size_raw": "1.4GB",
  "links": [
    { "kind": "download", "host": "hubcloud.xyz", "label": "1080p [1.4GB]", "url": "…" },
    { "kind": "stream",   "host": "streamtape.com", "label": "Watch online", "url": "…" },
    { "kind": "subtitle", "host": "your-site.example", "label": "English subtitle", "url": "…" }
  ],
  "summary": { "download": 6, "stream": 2, "subtitle": 1, "torrent": 0 },
  "first_seen": "2026-12-08T11:40:00.000Z",
  "last_seen": "2026-12-08T12:20:00.000Z"
}
```

### Link kinds

`download` (file hosts + direct `.mkv/.mp4/.zip` …), `stream` (streaming hosts, `.m3u8/.mpd`), `embed` (iframe players), `subtitle` (`.srt/.vtt/.ass`), `torrent` (`.torrent`, magnet), `image`, `page`.

Classification uses: file extension → host pattern → anchor text, and an explicit `data-kind="download|stream|…"` attribute on the source page always wins.

## 5. How the crawler works

1. **Section discovery** — nav / header / footer links, grouped by first path segment (`/moviesmod/...` → section `moviesmod`). `CRAWLER_SECTIONS` overrides it. If the home page is unreachable, the sections already in the index are reused (the API never goes empty).
2. **Listing walk** — follows `rel=next`, `.pagination`, “Next »” links; collects cards (link + poster + title).
3. **Detail extraction** — poster (`og:image` or the first content image), description, quality/languages/size/episode, then every `<a>`, `<iframe>`, `<video>`, `<source>` and `data-href` classified into a link record.
4. **Merge, never lose** — items are keyed by section + path, existing links are unioned with new ones, `first_seen` is preserved, and a section that fails to load keeps its previous data.
5. **Repeat** — the next run only changes rows whose `hash` changed.

Nothing found is ever dropped: new items are appended, updated items keep their old links too, and a temporarily broken page leaves the old record intact.

## 6. Project layout

```
media-hub/
├─ app/                # Next.js dashboard + API routes
│  ├─ api/{index,index.json,section,item,links,all,search,stats,crawl,img}
│  ├─ section/[slug]   item/[id]   search   docs
├─ lib/
│  ├─ crawler.mjs      section discovery, listing + detail extraction
│  ├─ classify.mjs     link kinds, quality/size/language/episode parsing
│  ├─ storage.mjs      JSON driver + Supabase driver (same interface)
│  ├─ api-data.mjs     read path used by routes and pages
│  └─ http.mjs         retries, timeouts, robots.txt
├─ scripts/crawl.mjs   CLI crawler (local + GitHub Actions)
├─ scripts/doctor.mjs  connectivity / storage health check
├─ supabase/schema.sql tables for the Supabase driver
├─ test/               offline fixture site + end-to-end test
└─ vercel.json         cron schedule
```

## 7. Operating notes

* `npm run doctor` — checks source reachability, storage driver and index state.
* `npm run crawl -- --section uhd --max-pages 2` — targeted refresh.
* `POST /api/crawl` with `X-Crawl-Token: $CRAWL_SECRET` — on-demand refresh from a phone or another service.
* Add your own host patterns in `lib/classify.mjs` (`DOWNLOAD_HOSTS`, `STREAM_HOSTS`) when you introduce a new file host.
* New sources: add a module under `lib/sources/` exporting `discoverSections()` and
  `crawlSection(section, onItem, log, ctx)` and register it in `lib/sources/index.mjs`.
* Poster proxy: keep `IMAGE_HOSTS` narrow in production so `/api/img` cannot be abused as an open proxy.
