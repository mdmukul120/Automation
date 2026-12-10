import test from "node:test";
import assert from "node:assert/strict";
import { getCatalog, allItems, queryItems, findItem } from "../lib/catalog.mjs";
import { normalize, safeUrl } from "../lib/sources.mjs";
import { GET, OPTIONS } from "../app/api/v1/[...path]/route.js";
const request = (path, query = "") =>
  GET(new Request(`https://test.example/api/v1/${path}${query}`), {
    params: Promise.resolve({ path: path.split("/") }),
  });
test("all source collections have actual imported data", () => {
  assert.equal(getCatalog().sections.length, 13);
  assert.ok(allItems().length > 400);
  assert.equal(new Set(allItems().map((x) => x.key)).size, allItems().length);
  for (const section of getCatalog().sections)
    assert.ok(section.items.length > 0);
});
test("search, filter, sort and pagination", () => {
  const r = queryItems(
    new URLSearchParams("q=iron&type=movie&section=marvel&limit=1"),
  );
  assert.equal(r.results[0].type, "movie");
  assert.ok(r.results[0].title.toLowerCase().includes("iron"));
  assert.equal(r.results.length, 1);
  assert.ok(r.total > 1);
  assert.equal(queryItems(new URLSearchParams("page=10000")).results.length, 0);
  assert.ok(findItem("movie", "1726"));
});
test("reject invalid filter and pagination", () => {
  for (const q of [
    "page=-1",
    "limit=101",
    "type=foo",
    "page=1.2",
    "limit=NaN",
    "section=missing",
  ])
    assert.throws(() => queryItems(new URLSearchParams(q)));
});
test("normalization restricts URLs and IDs", () => {
  assert.equal(safeUrl("javascript:alert(1)"), null);
  assert.equal(safeUrl("http://example.com"), null);
  assert.equal(normalize({ id: "../private", title: "bad" }, "x"), null);
  assert.equal(
    normalize(
      { id: 1, title: "Title (2026)", mediaType: "tv", poster: "javascript:x" },
      "test",
    ).poster,
    null,
  );
  assert.equal(
    normalize({ id: 1, title: "Title (2026)" }, "test").year,
    "2026",
  );
});
test("health and CORS preflight", async () => {
  const r = await request("health");
  assert.equal(r.status, 200);
  assert.equal((await r.json()).status, "ok");
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
  assert.equal(OPTIONS().status, 204);
});
test("API catalog, home, sections and specification", async () => {
  assert.equal((await (await request("sections")).json()).results.length, 13);
  assert.equal((await (await request("home")).json()).featured.id, "1726");
  assert.ok(
    (await (await request("catalog", "?q=iron&limit=1")).json()).total > 0,
  );
  const spec = await (await request("openapi.json")).json();
  assert.equal(spec.openapi, "3.1.0");
  assert.ok(spec.paths["/streams/{type}/{id}"]);
});
test("API errors do not touch upstream", async () => {
  assert.equal((await request("catalog", "?limit=0")).status, 400);
  assert.equal((await request("not-found")).status, 404);
  assert.equal((await request("streams/movie/1726", "?season=0")).status, 400);
  assert.equal((await request("titles/movie/1726/invalid")).status, 404);
});
