import Link from "next/link";
const endpoints = [
  [
    "/mlbd/by-slug?slug=bachelor-point&all_seasons=1",
    "Authenticated title/season lookup and extracted source links",
  ],
  ["/mlbd/status", "Server-side token availability (no token returned)"],
  ["/bongo?page=1", "Live Bongo listing from Hamyra MLBD, with pagination"],
  [
    "/mlbd/category?slug=bongo&kind=ott&page=1",
    "Compatibility alias for the Bongo listing",
  ],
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
      <h2>Bongo / Hamyra MLBD</h2>
      <p>
        <Link href="/bongo">Browse Bongo ↗</Link> or call{" "}
        <code>/api/v1/bongo?page=1</code>. The compatibility URL{" "}
        <code>/api/v1/mlbd/category?slug=bongo&amp;kind=ott&amp;page=1</code>{" "}
        returns the same normalized JSON. Only this fixed source and collection
        are supported; arbitrary source URLs cannot be proxied.
      </p>
      <pre>{`const response = await fetch('https://YOUR_SITE/api/v1/bongo?page=1');
if (!response.ok) throw new Error('Bongo provider unavailable');
const { results, page, totalPages, count, next, previous } = await response.json();`}</pre>
      <p>
        Each result preserves the source slug, title, kind, year, poster,
        language, quality_tag, quality_badge, type_badge and rating, and adds a
        namespaced key plus movie/tv type. The source provides no exact
        total-item count, so none is invented. MLBD slugs are not TMDB IDs: do
        not send them to the TMDB title or stream endpoints. This category
        response contains no video or download URLs.
      </p>
      <p>
        Pages accept integers 1–1000 (default 1). Provider results are cached
        for 5 minutes. Invalid queries return 400, out-of-range pages 404 when
        reported by the provider, provider/schema failures 502, rate limits 503
        with Retry-After: 60, and timeouts 504. Unlike the local catalog, this
        listing depends on a live external service.
      </p>
      <h2>Authenticated streaming by slug</h2>
      <p>
        <code>/api/v1/mlbd/by-slug?slug=bachelor-point&amp;all_seasons=1</code>{" "}
        uses the supplied <code>https://edge.hamyra.xyz/auth/token</code> token
        issuer on the server, then calls the fixed <code>/mlbd/by-slug</code>{" "}
        provider endpoint. No token is sent to the browser or included in API
        output. Tokens are cached briefly in server memory and refreshed once
        after a 401/403 response.
      </p>
      <pre>{`const res = await fetch('https://YOUR_SITE/api/v1/mlbd/by-slug?slug=bachelor-point&all_seasons=1');
if (!res.ok) throw new Error('Token issuer or stream provider unavailable');
const { title, streams, data, verified } = await res.json();
// streams: recognized HTTPS source URLs with kind, label, season and episode
// data: provider JSON with authentication fields and exact token echoes removed
// verified is always false: returned URLs are not proof of working playback.`}</pre>
      <p>
        The player at{" "}
        <Link href="/bongo/watch/bachelor-point">
          /bongo/watch/bachelor-point
        </Link>{" "}
        offers MP4/HLS and embed sources only after explicit selection. Other
        source URLs are shown as external links. Season/episode filters are
        available when that information is present in the provider response. No
        seasons, episodes or media links are fabricated.
      </p>
      <p>
        Category IDs such as <code>mKs_…</code> are not canonical streaming
        slugs. Category results expose <code>streamingSlugCandidate</code>,{" "}
        <code>streamingSlugVerified: false</code>, <code>streams</code> and{" "}
        <code>watch</code> lookup URLs. Candidates are derived from titles and
        may need correction. Bachelor Point’s <code>bachelor-point</code> slug
        was supplied by the user. Use the player’s slug field to enter an exact
        canonical slug.
      </p>
      <p>
        <code>/api/v1/mlbd/status</code> tests token availability only. It
        returns HTTP 200 with explicit ok/tokenAvailable booleans, even when the
        provider is unavailable. A successful token response does not verify
        lookup or playback. Stream/status responses use{" "}
        <code>Cache-Control: no-store</code>. The default authentication
        contract is GET token retrieval (POST fallback only for HTTP 405),
        common JSON token fields, then an Authorization: Bearer header. These
        defaults must be checked against the actual provider contract; a
        supplied token URL alone does not prove its method, request requirements
        or authorization header.
      </p>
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
