# Expose Hub — ad-free, auto-syncing link hub

A fast, ad-free hub for your own links and videos. Built with **Next.js (App Router) + Supabase + Vercel**.
No ad networks, no pop-ups, no "watch 3 ads to unlock" gates — content is always open.

```
Home  →  search · category chips · sort (new / popular / A–Z) · live updates
/v/<slug>       video detail with embed player, share, views, related
/c/<slug>       category listing
/tutorials      short guides
/links          your shortcut links
/about          how it works
/admin          password protected dashboard (add / edit / delete anything)
```

## Auto-sync — নতুন কিছু যোগ হলে সাইট নিজে থেকেই দেখায়

Three layers, so nothing needs a manual refresh:

| Layer | What it does |
|---|---|
| **ISR (10 min)** | Pages are statically served and re-built from Supabase every `CONTENT_REVALIDATE_SECONDS` (default 600 s). |
| **Client polling (60 s)** | An open page calls `/api/videos` once a minute and swaps in new items with a “নতুন” badge. |
| **`POST /api/sync`** | Drops the cache immediately — used by the Vercel cron (daily), the GitHub Action (every 10 min) and the admin “🔄 সিঙ্ক করুন” button. |

## Local development

```bash
cd expose-hub
cp .env.example .env.local     # fill SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (optional — demo data is used without them)
npm install
npm run dev                    # http://localhost:3000
npm run build                  # production build
```

Without Supabase credentials the app runs on a small public-domain demo catalogue, so the UI is always visible.

## Database

Run [`supabase/schema.sql`](./supabase/schema.sql) once in the Supabase SQL editor. It creates:

* `expose_categories` — name, emoji, slug, sort order
* `expose_videos` — title, description, thumbnail, `video_url`, `embed_url`, tags, views, schedule flags
* `expose_tutorials`, `expose_links`
* `expose_increment_view(uuid)` — atomic view counter used by `/api/views`

All tables have **RLS enabled with no policies**: only the service-role key (server side) can read or write,
so the browser never touches the database directly.

## Environment variables

| Variable | Required | Notes |
|---|---|---|
| `SUPABASE_URL` | yes | `https://<ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | server only — never expose to the client |
| `ADMIN_PASSWORD` | yes | password for `/admin` (change it!) |
| `NEXT_PUBLIC_SITE_NAME` | no | shown in the header, defaults to `Expose Hub` |
| `NEXT_PUBLIC_SITE_URL` | no | canonical URL used by metadata / sitemap |
| `CONTENT_REVALIDATE_SECONDS` | no | cache lifetime, default `600` |
| `SYNC_SECRET` | no | if set, `/api/sync` requires `x-sync-token` (admins and Vercel cron bypass it) |

## API

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/videos` | GET | full feed (used by the client poller) |
| `/api/views` | POST `{id}` | increment a view |
| `/api/sync` | POST/GET | force a cache refresh; returns the new counts |
| `/api/admin/login` · `/logout` | POST | admin session (httpOnly cookie) |
| `/api/admin/{videos\|categories\|tutorials\|links}` | GET/POST/PATCH/DELETE | CRUD behind the session |

## Adding content

1. Open `/admin` and sign in with `ADMIN_PASSWORD`.
2. Pick a tab, fill the form, **যোগ করুন**.
3. The public pages refresh immediately (the write path calls `revalidateTag` + `revalidatePath`).

Paste a YouTube / Vimeo / archive.org link into `video_url` and the player is generated automatically
(`youtube.com/watch?v=…`, `youtu.be/…`, `/shorts/…`, `vimeo.com/…`, `archive.org/details/…` and direct
`.mp4/.webm/.m3u8` all work). Use `embed_url` to force a specific embed.

## Deploying

The Vercel project **expose-hub** is already connected to this repository with **Root Directory = `expose-hub`**.
Production alias: <https://expose-hub-mdmukul120s-projects.vercel.app>.

> Git-triggered deployments are currently disabled for this project in Vercel
> (*Settings → Git → Deploy on push*). Enable it if you want a push to `main` to rebuild the site;
> content changes never need a deploy, because they live in Supabase.
