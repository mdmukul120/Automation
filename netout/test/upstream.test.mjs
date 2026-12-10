import test from "node:test";
import assert from "node:assert/strict";
import { metadata, playback } from "../lib/upstream.mjs";
import { GET } from "../app/api/v1/[...path]/route.js";

test("metadata falls back on upstream failure and preserves query", async (t) => {
  const original = process.env.TMDB_READ_TOKEN;
  delete process.env.TMDB_READ_TOKEN;
  t.after(() => {
    if (original === undefined) delete process.env.TMDB_READ_TOKEN;
    else process.env.TMDB_READ_TOKEN = original;
  });
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(url);
    return calls.length === 1
      ? new Response("", { status: 429 })
      : Response.json({ id: 1726, title: "Iron Man" });
  });
  assert.equal(
    (await metadata("movie/1726?append_to_response=videos")).id,
    1726,
  );
  assert.equal(calls.length, 2);
  const fallback = new URL(calls[1]);
  assert.equal(fallback.searchParams.get("path"), "/movie/1726");
  assert.equal(
    fallback.searchParams.get("query"),
    "?append_to_response=videos",
  );
});
test("resolved episode sources are typed; opaque codes never become guessed URLs", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ 2: "https://media.example/video.m3u8" }),
  );
  const data = await playback("tv", "13916", 3, 2);
  assert.equal(data.resolved, true);
  assert.equal(data.verified, false);
  assert.equal(data.sources[0].kind, "video");
  assert.ok(data.sources[1].url.includes("/13916/3/2"));
  globalThis.fetch.mock.mockImplementation(
    async () => new Response("opaque_file_code"),
  );
  const movie = await playback("movie", "1726");
  assert.equal(movie.resolved, false);
  assert.equal(movie.sources.length, 2);
});
test("known catalog titles gracefully degrade and episode failures return 502", async (t) => {
  t.mock.method(globalThis, "fetch", async () => {
    throw Error("offline");
  });
  const request = (path) =>
    GET(new Request("https://example.com/api/v1/" + path), {
      params: Promise.resolve({ path: path.split("/") }),
    });
  const title = await request("titles/movie/1726");
  assert.equal(title.status, 200);
  assert.equal((await title.json()).metadataAvailable, false);
  assert.equal((await request("titles/tv/13916/seasons/1")).status, 502);
  const links = await request("links/movie/1726");
  assert.equal(links.status, 200);
  const data = await links.json();
  assert.equal(data.verified, false);
  assert.equal(data.watch, "/watch/movie/1726");
});
