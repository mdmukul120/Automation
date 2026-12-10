import {
  allItems,
  findItem,
  getCatalog,
  queryItems,
} from "../../../../lib/catalog.mjs";
import { metadata, playback } from "../../../../lib/upstream.mjs";
export const dynamic = "force-dynamic";
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
};
function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      ...headers,
      ...(status !== 200 ? { "Cache-Control": "no-store" } : {}),
    },
  });
}
export function OPTIONS() {
  return new Response(null, { status: 204, headers });
}
export async function GET(request, { params }) {
  const { path } = await params;
  const [resource, type, id, extra, number] = path;
  const url = new URL(request.url);
  const catalog = getCatalog();
  try {
    if (resource === "health" && path.length === 1)
      return json({
        status: "ok",
        version: "1.0.0",
        updatedAt: catalog.updatedAt,
        items: allItems().length,
      });
    if (resource === "sections" && path.length === 1)
      return json({
        results: catalog.sections.map(({ items, ...s }) => ({
          ...s,
          count: items.length,
          endpoint: `/api/v1/catalog?section=${s.slug}`,
        })),
        updatedAt: catalog.updatedAt,
      });
    if (["catalog", "search"].includes(resource) && path.length === 1) {
      try {
        return json(queryItems(url.searchParams));
      } catch (e) {
        return json(
          { error: { code: "INVALID_QUERY", message: e.message } },
          400,
        );
      }
    }
    if (resource === "home" && path.length === 1)
      return json({
        featured: findItem("movie", "1726"),
        sections: catalog.sections.map((s) => ({
          slug: s.slug,
          title: s.title,
          count: s.items.length,
          items: s.items.slice(0, 12),
        })),
        updatedAt: catalog.updatedAt,
      });
    if (resource === "openapi.json" && path.length === 1)
      return json(openapi());
    if (
      !["titles", "streams", "links"].includes(resource) ||
      !["movie", "tv"].includes(type) ||
      !/^\d+$/.test(id || "")
    )
      return json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Endpoint not found. See /docs",
          },
        },
        404,
      );
    if (resource === "titles") {
      if (
        extra === "seasons" &&
        type === "tv" &&
        /^\d+$/.test(number || "") &&
        path.length === 5
      ) {
        if (Number(number) > 1000)
          return json(
            { error: { code: "INVALID_QUERY", message: "Invalid season" } },
            400,
          );
        try {
          return json(await metadata(`tv/${id}/season/${number}`));
        } catch {
          return json(
            {
              error: {
                code: "UPSTREAM_UNAVAILABLE",
                message: "Episode metadata is unavailable. Try again later.",
              },
            },
            502,
          );
        }
      }
      if (path.length !== 3)
        return json(
          { error: { code: "NOT_FOUND", message: "Endpoint not found" } },
          404,
        );
      const item = findItem(type, id);
      try {
        const detail = await metadata(
          `${type}/${id}?append_to_response=credits,videos,recommendations,images`,
        );
        return json({ ...item, ...detail, metadataAvailable: true });
      } catch {
        if (item)
          return json({
            ...item,
            metadataAvailable: false,
            notice: "Extended metadata is temporarily unavailable.",
          });
        return json(
          {
            error: {
              code: "UPSTREAM_UNAVAILABLE",
              message: "Title metadata unavailable",
            },
          },
          502,
        );
      }
    }
    if (path.length !== 3)
      return json(
        { error: { code: "NOT_FOUND", message: "Endpoint not found" } },
        404,
      );
    const season = Number(url.searchParams.get("season") || 1),
      episode = Number(url.searchParams.get("episode") || 1);
    if (
      ![season, episode].every(
        (x) => Number.isInteger(x) && x > 0 && x <= 10000,
      )
    )
      return json(
        {
          error: {
            code: "INVALID_QUERY",
            message: "season and episode must be positive integers (max 10000)",
          },
        },
        400,
      );
    if (resource === "streams")
      return json(await playback(type, id, season, episode));
    const item = findItem(type, id);
    return json({
      id,
      type,
      title: item?.title || null,
      poster: item?.poster || null,
      backdrop: item?.backdrop || null,
      details: `/title/${type}/${id}`,
      watch: `/watch/${type}/${id}`,
      api: `/api/v1/titles/${type}/${id}`,
      streams: `/api/v1/streams/${type}/${id}`,
      sources: item?.sections || [],
      ...(await playback(type, id, season, episode)),
    });
  } catch {
    return json(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: "Unable to complete request",
        },
      },
      500,
    );
  }
}
function openapi() {
  return {
    openapi: "3.1.0",
    info: {
      title: "NetOut API",
      version: "1.0.0",
      description:
        "Read-only, CORS-enabled catalog API. Streaming URLs are unverified third-party links.",
    },
    servers: [{ url: "/api/v1" }],
    paths: Object.fromEntries(
      [
        [
          "/bongo",
          "Live Bongo category listing from Hamyra MLBD (separate slug IDs; no playback URLs)",
        ],
        [
          "/mlbd/by-slug",
          "Authenticated MLBD title lookup with sanitized provider JSON and extracted HTTPS streaming links",
        ],
        [
          "/mlbd/status",
          "Server-side token availability; never returns the token",
        ],
        ["/health", "API health"],
        ["/home", "Featured title and collection previews"],
        ["/sections", "Available collections"],
        ["/catalog", "Paginated catalog"],
        ["/search", "Search titles"],
        ["/titles/{type}/{id}", "Title metadata"],
        ["/titles/tv/{id}/seasons/{season}", "Episode metadata"],
        ["/streams/{type}/{id}", "Player sources"],
        ["/links/{type}/{id}", "All title links"],
      ].map(([path, summary]) => [
        path,
        {
          get: {
            summary,
            parameters: [
              ...Array.from(path.matchAll(/\{(\w+)\}/g), (m) => ({
                name: m[1],
                in: "path",
                required: true,
                schema: { type: "string" },
              })),
              ...(path === "/mlbd/by-slug"
                ? [
                    {
                      name: "slug",
                      in: "query",
                      required: true,
                      schema: {
                        type: "string",
                        pattern: "^[a-z0-9][a-z0-9-]{0,159}$",
                      },
                      example: "bachelor-point",
                    },
                    {
                      name: "all_seasons",
                      in: "query",
                      schema: {
                        type: "string",
                        enum: ["0", "1"],
                        default: "1",
                      },
                    },
                  ]
                : []),
              ...(path === "/bongo"
                ? [
                    {
                      name: "page",
                      in: "query",
                      schema: {
                        type: "integer",
                        minimum: 1,
                        maximum: 1000,
                        default: 1,
                      },
                    },
                  ]
                : []),
              ...(["catalog", "search"].includes(path.slice(1))
                ? [
                    { name: "q", in: "query", schema: { type: "string" } },
                    {
                      name: "type",
                      in: "query",
                      schema: { type: "string", enum: ["movie", "tv"] },
                    },
                    {
                      name: "section",
                      in: "query",
                      schema: { type: "string" },
                    },
                    {
                      name: "page",
                      in: "query",
                      schema: { type: "integer", minimum: 1, default: 1 },
                    },
                    {
                      name: "limit",
                      in: "query",
                      schema: {
                        type: "integer",
                        minimum: 1,
                        maximum: 100,
                        default: 24,
                      },
                    },
                    {
                      name: "sort",
                      in: "query",
                      schema: { type: "string", enum: ["title", "year"] },
                    },
                  ]
                : []),
              ...(["streams", "links"].includes(path.split("/")[1])
                ? [
                    {
                      name: "season",
                      in: "query",
                      schema: { type: "integer", minimum: 1, default: 1 },
                    },
                    {
                      name: "episode",
                      in: "query",
                      schema: { type: "integer", minimum: 1, default: 1 },
                    },
                  ]
                : []),
            ],
            responses: {
              200: { description: "JSON result" },
              400: { description: "Invalid query" },
              404: { description: "Not found" },
              502: { description: "Upstream unavailable or invalid response" },
              ...(["/bongo", "/mlbd/by-slug", "/mlbd/status"].includes(path)
                ? {
                    503: {
                      description: "Upstream rate limited; Retry-After: 60",
                    },
                    504: { description: "Upstream timeout" },
                  }
                : {}),
            },
          },
        },
      ]),
    ),
  };
}
