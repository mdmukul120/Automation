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
