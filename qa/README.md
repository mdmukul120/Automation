# QA harness — নিজের সাইটে টেস্ট চালানোর জন্য

`qa/` ফোল্ডারে দুটি ফাইল আছে:

| ফাইল | কাজ |
|------|-----|
| `qa_runner.py` | আপনার সাইটের বিরুদ্ধে ফাংশনাল + সিকিউরিটি স্মোক টেস্ট চালায়, মার্কডাউন রিপোর্ট দেয় |
| `mock_site.py` | ডেমো/অফলাইন টেস্টের জন্য ছোট একটা নকল অ্যাডমিন প্যানেল (`/admin/login` → `/admin`) |

## ⚠️ আগে জেনে নিন

এই টুল **পাসওয়ার্ড বের করে না, অনুমান করে না, ব্রুটফোর্স করে না, কোনো লিংক/ওয়ার্ডলিস্ট স্ক্যান করে না**।
লগইন টেস্ট চালানোর জন্য **আপনার নিজের টেস্ট অ্যাকাউন্টের** ইমেইল/পাসওয়ার্ড দিতে হবে — শুধু environment
variable দিয়ে, কোনো ফাইলে বা কোডে নয়। ক্রেডেনশিয়াল আউটপুটে ও রিপোর্টে `qa***@example.com` টাইপে mask করা থাকে।

সাইটের মালিকানা না থাকলে এটা চালাবেন না — অননুমোদিত লগইন অ্যাটেম্পট বাংলাদেশ সাইবার সিকিউরিটি অ্যাক্ট ২০১৮-এর
আওতায় অপরাধ।

## ১. লোকালি ডেমো (ইন্টারনেট লাগে না)

```bash
python3 -m venv .venv && .venv/bin/pip install requests

# টার্মিনাল ১ — নকল অ্যাডমিন প্যানেল
.venv/bin/python qa/mock_site.py --port 8099

# টার্মিনাল ২ — টেস্ট চালান (ডিফল্ট টেস্ট অ্যাকাউন্ট: qa@example.com / Test1234!)
QA_USERNAME='qa@example.com' QA_PASSWORD='Test1234!' \
  .venv/bin/python qa/qa_runner.py --config qa/config.example.json --report qa/report.md
```

আউটপুট দেখতে পাবেন এরকম:

```
[FAIL] HTTPS: http scheme — test credentials would travel in clear text
[PASS] Auth guard: anonymous access redirected to /admin/login
[PASS] Login: qa*@example.com authenticated in 0.00s, landed on /admin, session cookie(s): sid
[WARN] Session cookie flags: sid: Secure missing
[PASS] Logout: session invalidated, protected page asks for login again
8 passed · 4 warnings · 1 failed · 1 skipped
```

`MOCK_HARDENED=1` দিয়ে সার্ভার চালালে (সব সিকিউরিটি হেডার) WARN-গুলো PASS হয়ে যাবে — অর্থাৎ চেকগুলো
সত্যিই পার্থক্য ধরে। নমুনা ফলাফল: [`report.demo.md`](report.demo.md)।

## ২. নিজের সাইটে চালানো

```bash
cp qa/config.example.json qa/config.local.json     # git-ignored
# config.local.json-এ base_url, login_path, protected_path বসান
export QA_USERNAME='qa-test@yourdomain.com'        # আলাদা,throw-away টেস্ট অ্যাডমিন
export QA_PASSWORD='...'
python3 qa/qa_runner.py --config qa/config.local.json --report qa/report.md
```

কলেজ প্যানেলের জন্য আগেই লেখা কনফিগ আছে: `qa/config.nimtalacollege.json` — **শুধু নিজের/নিজের প্রতিষ্ঠানের
সাইট হলে** চালাবেন, এবং টেস্ট অ্যাকাউন্ট নিজে তৈরি করে env দিয়ে দেবেন।

### কনফিগের ফিল্ড

| ফিল্ড | মানে |
|-------|------|
| `base_url` | সাইটের রুট, স্কিম সহ (`https://...`) |
| `login_path` / `protected_path` / `logout_path` | লগইন ফর্ম, লগইনের পরে পেজ, লগআউট |
| `success_marker` | লগইন সফল হলে পেজে যে লেখা থাকে (যেমন `Dashboard`); খালি রাখলে URL/ফর্ম দেখে অনুমান করবে |
| `login_form.username_field` / `password_field` | ফর্মের input name; খালি রাখলে অটো-ডিটেক্ট করবে |
| `rate_limit_attempts` | কত ব্যর্থ চেষ্টার পরে থ্রটল আশা করবেন |
| `username_env` / `password_env` | ক্রেডেনশিয়াল যে env ভেরিয়েবলে থাকবে |

## ৩. কী কী চেক হয়

| # | চেক | ফেল করলে মানে |
|---|-----|----------------|
| 1 | HTTPS | প্লেইন http-তে পাসওয়ার্ড যাচ্ছে |
| 2 | TLS certificate | সার্টিফিকেট expire/অবৈধ |
| 3 | Security headers | HSTS/CSP/X-Frame-Options/X-Content-Type-Options/Referrer-Policy/Permissions-Policy মিসিং |
| 4 | Server banner | সার্ভার ভার্সন ফাঁস হচ্ছে |
| 5 | Login page | ফর্ম পাওয়া গেল না, বা http-তে সাবমিট হচ্ছে |
| 6 | Auth guard | লগইন ছাড়াই `/admin` ২০০ রিটার্ন করছে (সবচেয়ে গুরুতর) |
| 7 | Login | টেস্ট অ্যাকাউন্ট দিয়ে ঢোকা যাচ্ছে না (CSRF টোকেন, ভুল পাসওয়ার্ড, থ্রটল) |
| 8 | Session cookie flags | `HttpOnly` / `Secure` / `SameSite` মিসিং |
| 9 | Authenticated page | লগইনের পরে পেজ রেন্ডার হচ্ছে না |
| 10 | Logout | লগআউটের পরেও সেশন জীবিত (সেশন ডেস্ট্রয় হচ্ছে না) |
| 11 | User enumeration | ভুল পাসওয়ার্ড আর অজানা ইউজার — ভিন্ন রেসপন্স দিলে ইমেইল প্রোব করা যায় |
| 12 | Error leakage | ইউজারনেমে কোট দিলে SQL এরর/স্ট্যাক ট্রেস ব্রাউজারে দেখাচ্ছে |
| 13 | robots.txt | অ্যাডমিন পাথ ক্রলার থেকে বাদ দেওয়া আছে কি না |
| 14 | Login rate limiting | `--rate-limit` দিলে শুধু (বোগাস অ্যাকাউন্ট দিয়ে) থ্রটল আছে কি না দেখে |

Exit code: `0` = কোনো FAIL নেই, `1` = FAIL আছে (CI-তে ব্যবহারের জন্য), `2` = কনফিগ সমস্যা।

### মনে রাখবেন

- `--rate-limit` বোগাস ইমেইল দিয়ে চালায়, তাই আসল অ্যাকাউন্ট লক হবে না — তবে রেট লিমিটারের window
  ভরে যেতে পারে; ব্লক দেখলে কিছুক্ষণ পরে রান করুন।
- লাইভ সাইটে enumeration/error-leak প্রোবও ব্যর্থ-লগইন হিসেবে গণ্য হয় — তাই IP-ভিত্তিক থ্রটল থাকলে
  প্রথম রানেই "already throttled" দেখতে পারেন; এটা স্বাভাবিক, টেস্টের ফলাফল নয়।
- পাসওয়ার্ড রিসেট/নতুন অ্যাডমিন বানানো DB থেকে করতে হলে আলাদা কথা — এ টুলের কাজ শুধু টেস্ট চালানো ও রিপোর্ট দেওয়া।

## ৪. CI-তে (GitHub Actions)

`.github/workflows/qa.yml` — Actions → **QA run** → *Run workflow*।
রিপোতে `QA_USERNAME` / `QA_PASSWORD` সিক্রেট সেট থাকলে রান হবে, না থাকলে স্কিপ করবে।
রিপোর্ট আর্টিফ্যাক্ট হিসেবে ডাউনলোড করা যাবে।
