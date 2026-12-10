# MyFlixBD Hub

স্বতন্ত্র Node 22 অ্যাপ: বিভাগভিত্তিক মুভি/সিরিজ ক্যাটালগ, JSON API এবং resumable scheduled crawler। অন্য `media-hub` / `expose-hub` অ্যাপ বদলায় না। **ডিপ্লয় করা হয়নি।**

## বর্তমান যাচাইয়ের সীমা

উৎসের হোমপেজ, একটি মুভি ও সিরিজের পেজের পাঠ্য সংস্করণ পরীক্ষা করা হয়েছে। স্যান্ডবক্সের সরাসরি নেটওয়ার্ক সংযোগে উৎসটি পাওয়া যায়নি; তাই সম্পূর্ণ লাইভ ক্রল বা player extraction সফল হয়েছে বলে দাবি করা হচ্ছে না। বানানো ডেটা না দিয়ে প্রাথমিক snapshot খালি রাখা হয়েছে। Offline fixture tests পার্সিং/পেজিনেশন/checkpoint/API যাচাই করে, উৎসের সব HTML variant নয়।

## স্থানীয়ভাবে চালান

```bash
cd myflixbd-hub
npm ci
npm test
npm run crawl
npm start
# http://localhost:3000
```

ঐচ্ছিক env: `.env.example` কপি করে `.env` বানান। Node সরাসরি `.env` লোড করে না:

```bash
node --env-file=.env scripts/crawl.mjs
node --env-file=.env server.mjs
```

`npm run build` snapshot/config উপস্থিতি যাচাই করে; এটি frontend bundle compile বা live crawl নয়। Plain HTML/CSS/JS এর জন্য আলাদা framework build লাগে না।

## কী সংগ্রহ করে

- একই origin-এর movie / tv-show, movie-genre / tv-genre listing এবং তাদের সব আবিষ্কৃত numbered pagination link।
- `wp-sitemap.xml`, `sitemap_index.xml`, robots-declared sitemap এবং nested sitemap।
- প্রতিটি unique title-এর নাম, poster URL, description, category memberships। এক title একাধিক বিভাগে থাকলেও এক রেকর্ড থাকে।
- Download-labelled anchors (অজানা hosting domain হলেও), video/source, player iframe, data attributes, JSON episode/file data ও literal MP4/HLS URL। প্রতিটি লিংকে kind, host ও direct flag থাকে।
- JS eval, browser execution, hidden AJAX discovery, external server resolution, CAPTCHA/DRM/login/paywall bypass **করে না**। অ্যাডাল্ট লিংক বাদ দেয়; বাহ্যিক লিংকে ক্রল করে না।
- লিংক না পেলে `stream_status: not_exposed_in_html`। Player URL পেলে তা কাজ করে/কনটেন্টের অধিকার আছে এমন নিশ্চয়তা নয়। ইমেজ URL সংরক্ষণ করে, ছবি বা ভিডিও ফাইল mirror করে না।

## কোনো রেকর্ড নীরবে হারানো নয়

প্রতি রানে default **150 URL task** বা প্রায় ১৫ মিনিটের runtime budget (একটির fetch retry সর্বোচ্চ ৩), এরপর queue ও checkpoint atomic write করে পরের রানে সেখান থেকে চলে। প্রতি ১০ task-এ disk checkpoint হয়। Cycle শেষে known titles আবার visit হয়, ফলে episode update নেওয়া হয়। পুরনো title কখনও auto-delete হয় না; failed detail fetch পুরনো record/links অক্ষত রাখে। সফল detail fetch সর্বশেষ link list দিয়ে পুরনো তালিকা বদলায়—expired link চিরকাল জমায় না।

Exhausted failures `/api/stats`-এ দেখা যায় এবং পরের cycle-এ আবার চেষ্টা হয়। আগেই retry করতে:

```bash
node scripts/crawl.mjs --retry-failures
```

`complete: true` মানে বর্তমান discovery graph শেষ এবং কোনো unresolved failure নেই; **সাইটের শতভাগ কনটেন্ট পাওয়া গেছে এমন নিশ্চয়তা নয়**। Unlinked pages, JS-generated navigation, নতুন path pattern, geoblock ও HTML পরিবর্তনে adapter আপডেট লাগতে পারে। Missing optional sitemap (404) failure নয়। Robots নিষেধ মানা হয়; robots পড়া না গেলে fail-closed। Redirect follow করা হয় না—canonical domain বদলালে source আপডেট করে নতুন snapshot ব্যবহার করুন।

একই snapshot-এ একসঙ্গে একাধিক local crawler চালাবেন না। Workflow-এ concurrency guard আছে। বড় catalog হলে database/queue storage ব্যবহার করা উচিত; এই সংস্করণ JSON snapshot ভিত্তিক।

## API

| Endpoint | কাজ |
|---|---|
| `/api/all` | সব মুভি/সিরিজ (paginated) |
| `/api/sections` | আলাদা বিভাগ ও count |
| `/api/section/movies` | মুভি বিভাগ |
| `/api/section/series` | সিরিজ বিভাগ |
| `/api/section/movie-genre-hindi` | আবিষ্কৃত নির্দিষ্ট বিভাগ |
| `/api/item/{id}` | title, image, সব link |
| `/api/search?q=example` | নাম/description search |
| `/api/links?kind=stream` | streaming links |
| `/api/links?kind=download` | download links |
| `/api/links?kind=embed` | iframe/player server URLs |
| `/api/stats` | freshness, pending queue, failure details |

List endpoints: `page`, `limit` (default 36, max 200), `section`, `type=movie|series`, `q`। সব রেকর্ড পেতে response-এর `pages` পর্যন্ত iterate করুন; `/api/all` unlimited response নয়।

ওয়েব ক্যাটালগ প্রতি ৬০ সেকেন্ডে refresh হয়। Item খুললে image/source/download/player links পাওয়া যায়। Native MP4/WebM inline play হয়; HLS/iframe/server অন্য ট্যাবে খোলে। উৎসের CORS/hotlink/token/codec সীমাবদ্ধতা bypass নয়। নিরাপত্তার জন্য third-party iframe embed করা হয় না।

## অটোমেটিক সিঙ্ক

`.github/workflows/myflixbd-sync.yml` প্রতি ঘণ্টার ১৭ ও ৪৭ মিনিটে চলে; test করে, budget পর্যন্ত crawl করে, checkpoint একই workflow branch-এ push করে। কোনো deploy step নেই। GitHub Actions schedule **default branch-এ workflow থাকলেই সক্রিয় হয়**, এবং সময় best-effort; এই feature branch-এ শুধু push করলে cron চালু হয় না। Default branch-এ workflow না থাকলে Actions UI-তে manual run-ও প্রথমে দেখাবে না। প্রয়োজনমতো workflow default branch-এ নেওয়া বা নিজস্ব scheduler থেকে চালানো ব্যবহারকারীর কাজ—এই প্রজেক্ট তা নিজে merge/deploy করে না। Repository Actions-এ read/write workflow permission অনুমতি দিতে হবে। Branch protection bot push আটকালে checkpoint artifact আলাদাভাবে সংরক্ষণ করতে হবে।

নিজস্ব Linux cron বিকল্প (absolute directory ব্যবহার করুন):

```cron
*/30 * * * * cd /path/to/Automation/myflixbd-hub && /usr/bin/flock -n /tmp/myflixbd-crawl.lock /usr/bin/node scripts/crawl.mjs >> /var/log/myflixbd-crawl.log 2>&1
```

## Vercel-ready, কিন্তু ডিপ্লয় নয়

ZIP extract করুন এবং **`myflixbd-hub`-কে Root Directory** করে Git repository import করুন, Framework `Other`, Node 22। `vercel.json` static dashboard ও Node API routing দেয়। ZIP সরাসরি dashboard-এ drop করে deployment সমর্থিত ধরে নেবেন না; Git import বা Vercel CLI ব্যবহার করতে হয়।

Vercel function-এর disk স্থায়ী নয়, তাই সেখানে cron crawler চালানো হয় না। GitHub Actions/local runner snapshot তৈরি করে। Production-এ নতুন snapshot দেখতে দুটো বিকল্প:

1. নতুন commit থেকে redeploy (স্বাভাবিক Git integration); অথবা
2. Environment-এ `SNAPSHOT_REPOSITORY=mdmukul120/Automation`, `SNAPSHOT_REF=arena/5ff18385-automation`, `SNAPSHOT_PATH=myflixbd-hub/data/catalog.json` দিন। API GitHub Contents API দিয়ে সর্বশেষ snapshot পড়ে; এক মিনিটের memory/CDN cache থাকে। Private repo হলে server-only `SNAPSHOT_TOKEN` fine-grained Contents:read token প্রয়োজন। Remote fetch ব্যর্থ হলে bundled snapshot fallback হয়, response-এ warning থাকে। Token কখনও frontend-এ রাখবেন না। বড় snapshot-এর ক্ষেত্রে GitHub API size/rate limit বিবেচনায় database/CDN storage নিন।

এই turn-এ কোনো token তৈরি, app connection পরিবর্তন বা deployment করা হয়নি। নিজের/অনুমোদিত কনটেন্টের জন্য ব্যবহার করুন এবং উৎসের terms/robots মেনে চলুন।
