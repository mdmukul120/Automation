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
    method: 'GET|POST',
    path: '/api/crawl',
    desc: 'Run a crawl slice now. Needs X-Crawl-Token (or the Vercel cron header).',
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
