import Link from "next/link";
const endpoints = [
  ["/health", "API and snapshot status"],
  ["/home", "Featured title and collection previews"],
  ["/sections", "All 13 collections with counts"],
  [
    "/catalog?q=iron&type=movie&page=1&limit=24",
    "Search, filters and pagination",
  ],
  ["/search?q=marvel", "Title search (same parameters as catalog)"],
  ["/titles/movie/1726", "Movie details, cast, videos and recommendations"],
  ["/titles/tv/13916", "TV series details"],
  ["/titles/tv/13916/seasons/1", "Season episodes"],
  ["/streams/movie/1726", "Available third-party player links"],
  ["/streams/tv/13916?season=1&episode=1", "Episode player links"],
  ["/links/movie/1726", "Title, images, internal links and player links"],
  ["/openapi.json", "Machine-readable OpenAPI 3.1 specification"],
];
export const metadata = { title: "Developer API — NetOut" };
export default function Docs() {
  return (
    <main className="docs">
      <header>
        <Link className="brand" href="/">
          NETOUT
          <span />
        </Link>
        <Link className="secondary-button" href="/">
          ← Back to browsing
        </Link>
      </header>
      <p className="eyebrow">BUILT TO CONNECT · V1.0</p>
      <h1>
        Great stories.
        <br />
        One simple API<span className="red-dot">.</span>
      </h1>
      <p>
        Use the NetOut catalog in your website or application. All endpoints
        return JSON, support cross-origin requests, and require no API key.
      </p>
      <pre>GET /api/v1/catalog</pre>
      <h2>Try it</h2>
      <pre>{`// Replace YOUR_SITE with this website’s origin.
const response = await fetch(
  'https://YOUR_SITE/api/v1/catalog?section=anime&limit=12'
);
if (!response.ok) throw new Error('Request failed');
const { results, total, page, totalPages } = await response.json();
console.log(results);`}</pre>
      <h2>Endpoints</h2>
      <table>
        <thead>
          <tr>
            <th>GET /api/v1</th>
            <th>Response</th>
          </tr>
        </thead>
        <tbody>
          {endpoints.map(([path, desc]) => (
            <tr key={path}>
              <td>
                <Link href={"/api/v1" + path} target="_blank">
                  <code>{path}</code>
                </Link>
              </td>
              <td>{desc}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Filtering & pagination</h2>
      <p>
        <code>q</code>: case-insensitive title search · <code>type</code>: movie
        or tv · <code>section</code>: collection slug · <code>page</code>:
        1–10000 · <code>limit</code>: 1–100 (default 24) · <code>sort</code>:
        title or year.
      </p>
      <pre>{`{
  "results": [{
    "id": "1726", "key": "movie-1726", "type": "movie",
    "title": "Iron Man", "poster": "https://…",
    "backdrop": "https://…", "sections": ["marvel"]
  }],
  "page": 1, "limit": 24, "total": 1,
  "totalPages": 1, "updatedAt": "ISO-8601 timestamp"
}`}</pre>
      <h2>Data & availability</h2>
      <ul>
        <li>
          All 12 collections referenced by the uploaded page, plus its
          latest-updates feed, are imported into a versioned local snapshot.
          Browsing and search do not depend on a live external API.
        </li>
        <li>
          Extended title details and episode metadata are retrieved from the
          original site’s metadata provider. An optional server-only{" "}
          <code>TMDB_READ_TOKEN</code> switches this to the official TMDB API.
        </li>
        <li>
          Read responses are CDN-cacheable for 5 minutes. Metadata is cached for
          1 hour; resolved stream links for 15 minutes.
        </li>
        <li>
          Profiles, My List and recently watched titles are browser-local,
          separated by profile. There are no public profile-write endpoints or
          cloud accounts.
        </li>
        <li>
          To refresh all collections, run <code>npm run sync</code> and
          redeploy. The included GitHub workflow refreshes snapshots daily when
          enabled on the default branch.
        </li>
      </ul>
      <p className="notice">
        Player URLs are third-party links, not hosted videos. A generated player
        URL does not prove that a video exists or can be played. The API
        explicitly returns <code>verified: false</code>. Ads, provider
        restrictions, region blocks and availability are outside this
        application’s control. Only use content and imagery you are authorized
        to use.
      </p>
      <h2>Errors</h2>
      <p>
        Invalid filters return HTTP 400. Unknown endpoints return 404. If
        episode metadata cannot be fetched, the API returns 502. Known catalog
        titles remain available with <code>metadataAvailable: false</code> when
        extended metadata fails.
      </p>
      <pre>{`{"error":{"code":"INVALID_QUERY","message":"type must be movie or tv"}}`}</pre>
      <p>
        <Link
          className="secondary-button"
          href="/api/v1/openapi.json"
          target="_blank"
        >
          Open API specification ↗
        </Link>
      </p>
      <p className="muted">
        Independent rebuild based on the user-supplied NetOut HTML. No
        affiliation with TMDB, Marvel, or third-party providers.
      </p>
    </main>
  );
}
