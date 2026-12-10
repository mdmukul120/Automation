import test from "node:test";
import assert from "node:assert/strict";
import { bongoPage, normalizeBongoItem } from "../lib/bongo.mjs";
import { GET, OPTIONS } from "../app/api/v1/bongo/route.js";
import {
  GET as aliasGET,
  OPTIONS as aliasOPTIONS,
} from "../app/api/v1/mlbd/category/route.js";
import { GET as mainGET } from "../app/api/v1/[...path]/route.js";

// Small fixture based on the supplied category response, not a catalog snapshot.
const movie = {
  slug: "mKs_rle4ngkwhqvecilqadl2tai2vy",
  kind: "movie",
  title: "Khunsuti",
  year: 2026,
  poster: "https://img.movielinkapp.com/poster_ing5216b207d5bd1d.webp",
  language: "Bangla",
  quality_tag: "Full HD",
  quality_badge: "WEB-DL",
  type_badge: "Movie",
  rating: null,
};
const series = {
  slug: "mKs_335fvjyoxhmhamog6irm4hc6aq",
  kind: "series",
  title: "Bachelor Point",
  year: 2026,
  poster: "https://img.movielinkapp.com/poster_ing465c62e5ed2dba.jpg",
  language: "Bangla",
  quality_tag: "S05 [Ep 135-140 Completed]",
  quality_badge: "WEB-DL",
  type_badge: "Series",
  rating: 10,
};
const fixture = (page = 1, total = 11, items = [movie, series]) => ({
  ok: true,
  kind: "ott",
  slug: "bongo",
  page,
  total_pages: total,
  count: items.length,
  items,
});
const request = (query = "") =>
  new Request(`https://netout.example/api/v1/bongo${query}`);

test("Bongo query validation is bounded and collection is allowlisted", () => {
  assert.equal(bongoPage(new URLSearchParams()), 1);
  assert.equal(
    bongoPage(new URLSearchParams("page=11&slug=bongo&kind=ott")),
    11,
  );
  for (const q of [
    "page=",
    "page=0",
    "page=-1",
    "page=1.5",
    "page=1001",
    "page=NaN",
    "page=1e2",
    "slug=other",
    "kind=movie",
  ])
    assert.throws(
      () => bongoPage(new URLSearchParams(q)),
      (error) => error.status === 400,
    );
});
test("Bongo normalization preserves editions, separates IDs and sanitizes posters", () => {
  const item = normalizeBongoItem(series);
  assert.equal(item.type, "tv");
  assert.equal(item.id, series.slug);
  assert.equal(item.key, `mlbd-${series.slug}`);
  assert.equal(item.quality_tag, series.quality_tag);
  assert.equal(item.rating, 10);
  assert.equal(
    normalizeBongoItem({ ...movie, poster: "javascript:alert(1)" }).poster,
    null,
  );
  assert.equal(
    normalizeBongoItem({
      ...movie,
      poster: "https://user:pass@example.com/a.jpg",
    }).poster,
    null,
  );
  assert.throws(() => normalizeBongoItem({ ...movie, slug: "../../private" }));
});
test("Bongo API fetches fixed host only, returns pagination, CORS and cache headers", async (t) => {
  let called;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    called = { url, options };
    return Response.json(fixture(2));
  });
  const response = await GET(
    request("?page=2&url=https://private.example/secret"),
  );
  assert.equal(response.status, 200);
  assert.equal(new URL(called.url).origin, "https://api.hamyra.xyz");
  assert.equal(
    called.url,
    "https://api.hamyra.xyz/mlbd/category?slug=bongo&kind=ott&page=2",
  );
  assert.equal(called.options.redirect, "error");
  assert.equal(called.options.next.revalidate, 300);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.match(response.headers.get("cache-control"), /s-maxage=300/);
  const data = await response.json();
  assert.equal(data.results.length, 2);
  assert.equal(data.totalPages, 11);
  assert.equal(data.previous, "/api/v1/bongo?page=1");
  assert.equal(data.next, "/api/v1/bongo?page=3");
  assert.equal("total" in data, false);
  assert.equal(data.results[0].type, "movie");
  assert.equal(data.results[1].type, "tv");
});
test("Bongo last page, compatibility alias and preflight", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json(fixture(11)));
  const response = await aliasGET(
    new Request(
      "https://example.com/api/v1/mlbd/category?slug=bongo&kind=ott&page=11",
    ),
  );
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.next, null);
  assert.equal(data.hasNextPage, false);
  assert.equal(OPTIONS().status, 204);
  assert.equal(aliasOPTIONS().headers.get("access-control-allow-origin"), "*");
});
test("Bongo rejects bad queries without calling provider", async (t) => {
  const mocked = t.mock.method(globalThis, "fetch", async () => {
    throw Error("should not call");
  });
  assert.equal((await GET(request("?page=0"))).status, 400);
  assert.equal((await GET(request("?kind=other"))).status, 400);
  assert.equal(mocked.mock.callCount(), 0);
});
test("Bongo provider failures are structured and never cached", async (t) => {
  const mocked = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("", { status: 429 }),
  );
  let response = await GET(request());
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("retry-after"), "60");
  assert.equal(response.headers.get("cache-control"), "no-store");
  mocked.mock.mockImplementation(async () => {
    throw new DOMException("timeout", "TimeoutError");
  });
  response = await GET(request());
  assert.equal(response.status, 504);
  assert.equal((await response.json()).error.code, "UPSTREAM_TIMEOUT");
  mocked.mock.mockImplementation(async () => {
    throw Error("private upstream stack");
  });
  response = await GET(request());
  assert.equal(response.status, 502);
  assert.ok(!(await response.text()).includes("private upstream stack"));
  mocked.mock.mockImplementation(
    async () => new Response("bad gateway", { status: 500 }),
  );
  assert.equal((await GET(request())).status, 502);
});
test("Bongo rejects malformed JSON, wrong pages, unsafe IDs and schema drift", async (t) => {
  const mocked = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("not JSON"),
  );
  assert.equal((await GET(request())).status, 502);
  for (const data of [
    { ...fixture(), ok: false },
    { ...fixture(), items: {} },
    fixture(2),
    { ...fixture(), count: 999 },
    fixture(1, 11, [{ ...movie, slug: "../x" }]),
  ]) {
    mocked.mock.mockImplementation(async () => Response.json(data));
    assert.equal((await GET(request())).status, 502);
  }
  mocked.mock.mockImplementation(async () =>
    Response.json(fixture(12, 11, [])),
  );
  assert.equal((await GET(request("?page=12"))).status, 404);
});
test("OpenAPI documents the Bongo endpoint and pagination", async () => {
  const response = await mainGET(
    new Request("https://example.com/api/v1/openapi.json"),
    { params: Promise.resolve({ path: ["openapi.json"] }) },
  );
  const spec = await response.json();
  const route = spec.paths["/bongo"].get;
  assert.ok(
    route.parameters.some(
      (p) => p.name === "page" && p.schema.maximum === 1000,
    ),
  );
  assert.ok(route.responses[504]);
});
