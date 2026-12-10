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

## 4. QA harness — test your own site's admin login → `qa/`
Black-box smoke + security checks (HTTPS/TLS, security headers, auth guard, session cookie flags, logout,
user enumeration, error leakage, robots, optional login rate limiting) with a markdown report.

```bash
python3 -m venv .venv && .venv/bin/pip install requests
.venv/bin/python qa/mock_site.py --port 8099          # demo app, offline
QA_USERNAME='qa@example.com' QA_PASSWORD='Test1234!' \
  .venv/bin/python qa/qa_runner.py --config qa/config.example.json --report qa/report.md
```

Credentials come **only** from environment variables — the runner never guesses, scrapes or brute-forces them,
and masks them in all output. Sample run: [`qa/report.demo.md`](qa/report.demo.md).

Full documentation (বাংলায়): [`qa/README.md`](qa/README.md).

## 5. Notices — print-ready notice builder → `notices/`
A4 letterhead notice in Bengali (ref no, date, subject, bullet lists, signature) as one HTML file you can
edit and print to PDF, plus a plain-text version for pasting into any CMS notice editor.

```bash
# open in a browser, edit the [bracketed] fields, then Print → Save as PDF
xdg-open notices/notice.html     # macOS: open notices/notice.html
```

Screen preview: <http://localhost:8090/notice.html> after `cd notices && python3 -m http.server 8090`.

Guide (বাংলায়): [`notices/README.md`](notices/README.md).
