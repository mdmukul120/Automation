const ENDPOINTS = [
  {
    method: 'GET',
    path: '/api/index',
    desc: 'Catalogue: sections, counts, last crawl runs.',
    example: 'curl https://YOUR-APP.vercel.app/api/index',
  },
  {
    method: 'GET',
    path: '/api/index.json?full=1',
    desc: 'Whole catalogue with every item inlined (large).',
    example: 'curl "https://YOUR-APP.vercel.app/api/index.json?full=1" > all.json',
  },
  {
    method: 'GET',
    path: '/api/section/<slug>',
    desc: 'All items of one section + their classified links. Filters: kind, q, with=links, page, limit, format=json|m3u8|txt.',
    example: 'curl "https://YOUR-APP.vercel.app/api/section/moviesmod?kind=download"',
  },
  {
    method: 'GET',
    path: '/api/item/<id>',
    desc: 'Single item, every link grouped by kind.',
    example: 'curl https://YOUR-APP.vercel.app/api/item/0f3c9a1b2c3d4e5f',
  },
  {
    method: 'GET',
    path: '/api/links',
    desc: 'Flat link feed. Filters: kind=download|stream|embed|subtitle|torrent, section, q, limit.',
    example: 'curl "https://YOUR-APP.vercel.app/api/links?kind=stream&limit=50"',
  },
  {
    method: 'GET',
    path: '/api/all',
    desc: 'Every section with its items in a single response.',
    example: 'curl "https://YOUR-APP.vercel.app/api/all?limit=50&with=links"',
  },
  {
    method: 'GET',
    path: '/api/search?q=',
    desc: 'Search across all sections.',
    example: 'curl "https://YOUR-APP.vercel.app/api/search?q=chosen"',
  },
  {
    method: 'GET',
    path: '/api/stats',
    desc: 'Crawl history and totals.',
    example: 'curl https://YOUR-APP.vercel.app/api/stats',
  },
  {
    method: 'GET',
    path: '/api/crawl?probe=1',
    desc: 'Health probe: how many items every configured archive collection exposes (no writes).',
    example: 'curl "https://YOUR-APP.vercel.app/api/crawl?probe=1&token=$CRAWL_SECRET"',
  },
  {
    method: 'GET|POST',
    path: '/api/crawl',
    desc: 'Run a crawl now. Needs X-Crawl-Token (or the Vercel cron header). Filters: section=<slug>, fresh=1 (skip edge cache), debug=1 (return the crawler log).',
    example: 'curl -X POST -H "X-Crawl-Token: $CRAWL_SECRET" https://YOUR-APP.vercel.app/api/crawl',
  },
  {
    method: 'GET',
    path: '/api/img?u=<encoded url>',
    desc: 'Poster proxy (host allow list via IMAGE_HOSTS).',
    example: 'GET /api/img?u=https%3A%2F%2Fexample.com%2Fposter.jpg',
  },
];

export const metadata = { title: 'MediaHub — API docs' };

export default function DocsPage() {
  return (
    <>
      <h1>API</h1>
      <p className="sub">
        Every endpoint returns JSON (except <code>format=m3u8|txt</code> and the image proxy). CORS is open, so the API
        can be used directly from an app, a TV box or another server.
      </p>

      {ENDPOINTS.map((e) => (
        <div className="doc" key={e.path}>
          <h3>
            <span className="pill">{e.method}</span> <span className="mono">{e.path}</span>
          </h3>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            {e.desc}
          </p>
          <pre>{e.example}</pre>
        </div>
      ))}

      <h2>Posters</h2>
      <p className="sub">
        Posters are proxied through <code>/api/img</code> and cached, so a poster host that blocks hot-linking still
        renders. Every item keeps its original <code>poster</code> URL in the JSON as well.
      </p>

      <h2>Automatic refresh</h2>
      <p className="sub">
        A Vercel cron calls <code>/api/crawl</code> daily and the GitHub Actions workflow sweeps every section every 30
        minutes. Each run advances the catalogue: items are upserted by id, so nothing duplicates and{' '}
        <code>first_seen</code> is kept.
      </p>

      <h2>Link kinds</h2>
      <table>
        <thead>
          <tr>
            <th>kind</th>
            <th>Meaning</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <span className="pill download">download</span>
            </td>
            <td>File hosts and direct files (.mkv/.mp4/.zip…) found on the detail page</td>
          </tr>
          <tr>
            <td>
              <span className="pill stream">stream</span>
            </td>
            <td>Streaming hosts and HLS/DASH manifests (.m3u8/.mpd)</td>
          </tr>
          <tr>
            <td>
              <span className="pill embed">embed</span>
            </td>
            <td>iframe / player embeds</td>
          </tr>
          <tr>
            <td>
              <span className="pill subtitle">subtitle</span>
            </td>
            <td>.srt / .vtt / .ass files</td>
          </tr>
          <tr>
            <td>
              <span className="pill torrent">torrent</span>
            </td>
            <td>.torrent files and magnet links</td>
          </tr>
        </tbody>
      </table>
    </>
  );
}
