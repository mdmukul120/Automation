import test from "node:test";
import assert from "node:assert/strict";
import {
  clearHamyraTokenCache,
  getHamyraToken,
  authenticatedHamyraFetch,
  hamyraAuthStatus,
} from "../lib/hamyra-auth.mjs";
import {
  streamingQuery,
  extractStreamingLinks,
  sanitizeStreamingData,
} from "../lib/hamyra-streams.mjs";
import { GET as streamGET, OPTIONS } from "../app/api/v1/mlbd/by-slug/route.js";
import { GET as statusGET } from "../app/api/v1/mlbd/status/route.js";

const token = "unit-test-token-not-a-real-credential";
const request = (q = "slug=bachelor-point&all_seasons=1") =>
  new Request("https://example.com/api/v1/mlbd/by-slug?" + q);
function setup(t) {
  clearHamyraTokenCache();
  const env = {
    method: process.env.HAMYRA_TOKEN_METHOD,
    header: process.env.HAMYRA_AUTH_HEADER,
  };
  delete process.env.HAMYRA_TOKEN_METHOD;
  delete process.env.HAMYRA_AUTH_HEADER;
  t.after(() => {
    clearHamyraTokenCache();
    if (env.method === undefined) delete process.env.HAMYRA_TOKEN_METHOD;
    else process.env.HAMYRA_TOKEN_METHOD = env.method;
    if (env.header === undefined) delete process.env.HAMYRA_AUTH_HEADER;
    else process.env.HAMYRA_AUTH_HEADER = env.header;
  });
}

test("streaming slug validation rejects traversal, arbitrary URLs and invalid all_seasons", () => {
  assert.deepEqual(streamingQuery(new URLSearchParams("slug=bachelor-point")), {
    slug: "bachelor-point",
    allSeasons: true,
  });
  for (const query of [
    "slug=../secret",
    "slug=https://other.example",
    "slug=mKs_encoded",
    "slug=",
    "slug=x&all_seasons=true",
  ])
    assert.throws(
      () => streamingQuery(new URLSearchParams(query)),
      (e) => e.status === 400,
    );
});
test("token retrieval is server-only, cache-bounded and concurrent requests are coalesced", async (t) => {
  setup(t);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url, options });
    return Response.json({ ok: true, data: { token, expires_in: 60 } });
  });
  assert.deepEqual(
    await Promise.all([getHamyraToken(), getHamyraToken(), getHamyraToken()]),
    [token, token, token],
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://edge.hamyra.xyz/auth/token");
  assert.equal(calls[0].options.cache, "no-store");
  assert.equal(calls[0].options.redirect, "error");
  const status = await hamyraAuthStatus();
  assert.equal(status.tokenAvailable, true);
  assert.ok(!JSON.stringify(status).includes(token));
});
test("POST fallback happens only after a GET 405 and contains no request body", async (t) => {
  setup(t);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push(options);
    return options.method === "GET"
      ? new Response("", { status: 405 })
      : Response.json({ access_token: token });
  });
  assert.equal(await getHamyraToken(), token);
  assert.deepEqual(
    calls.map((x) => x.method),
    ["GET", "POST"],
  );
  assert.ok(calls.every((x) => !x.body));
});
test("explicit zero token TTL is not cached and invalid issuer bodies are rejected", async (t) => {
  setup(t);
  const mocked = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ token, expires_in: 0 }),
  );
  await getHamyraToken();
  await getHamyraToken();
  assert.equal(mocked.mock.callCount(), 2);
  clearHamyraTokenCache();
  mocked.mock.mockImplementation(
    async () => new Response("<html>not a token</html>"),
  );
  await assert.rejects(
    getHamyraToken(),
    (e) => e.code === "AUTH_TOKEN_INVALID",
  );
});
test("stream authentication refreshes once on 401 and cannot be sent to another host", async (t) => {
  setup(t);
  let authCalls = 0,
    streamCalls = 0;
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.includes("/auth/token"))
      return Response.json({ token: `${token}-${++authCalls}` });
    streamCalls++;
    sent.push(options.headers.authorization);
    return streamCalls === 1
      ? new Response("", { status: 401 })
      : Response.json({ ok: true });
  });
  const { response } = await authenticatedHamyraFetch(
    "https://edge.hamyra.xyz/mlbd/by-slug?slug=bachelor-point&all_seasons=1",
  );
  assert.equal(response.status, 200);
  assert.equal(authCalls, 2);
  assert.equal(streamCalls, 2);
  assert.deepEqual(sent, [`Bearer ${token}-1`, `Bearer ${token}-2`]);
  await assert.rejects(
    authenticatedHamyraFetch("https://private.example/mlbd/by-slug"),
    (e) => e.status === 400,
  );
  await assert.rejects(
    authenticatedHamyraFetch("https://edge.hamyra.xyz/other"),
    (e) => e.status === 400,
  );
});
test("tokens are never leaked in streamed JSON, titles, fields, headers or echoed URLs", async (t) => {
  setup(t);
  // Synthetic provider shape: live upstream payload was not available to local tools.
  t.mock.method(globalThis, "fetch", async (url) =>
    url.includes("/auth/token")
      ? Response.json({ token })
      : Response.json({
          ok: true,
          title: "Bachelor Point",
          token,
          data: {
            authorization: token,
            headers: { Authorization: `Bearer ${token}` },
            seasons: [
              {
                season_number: 5,
                episodes: [
                  {
                    episode_number: 135,
                    name: "Episode 135",
                    sources: [
                      {
                        label: "1080p",
                        url: "https://media.example/episode.m3u8",
                      },
                      {
                        label: "Embed",
                        embed_url: "https://player.example/embed/135",
                      },
                      { url: `https://example.com/token?value=${token}` },
                    ],
                  },
                ],
              },
            ],
          },
        }),
  );
  const response = await streamGET(request());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  const text = await response.text();
  assert.ok(!text.includes(token));
  const data = JSON.parse(text);
  assert.equal(data.count, 2);
  assert.equal(data.verified, false);
  assert.equal(data.streams[0].kind, "hls");
  assert.equal(data.streams[0].season, 5);
  assert.equal(data.streams[0].episode, 135);
  assert.equal(data.streams[1].kind, "embed");
  assert.ok(!("token" in data.data));
  assert.ok(!("headers" in data.data.data));
});
test("source extraction ignores images, subtitles and unsafe schemes", () => {
  const links = extractStreamingLinks({
    poster: "https://example.com/a.jpg",
    subtitles: { url: "https://example.com/sub.vtt" },
    sources: [
      { url: "javascript:alert(1)" },
      { url: "https://media.example/video.mp4" },
      { url: "https://media.example/video.mp4" },
      { download_url: "https://media.example/video.mkv" },
    ],
  });
  assert.equal(links.length, 2);
  assert.equal(links[0].kind, "video");
  assert.equal(links[1].kind, "download");
  assert.ok(
    !JSON.stringify(
      sanitizeStreamingData({ token, echo: encodeURIComponent(token) }, token),
    ).includes(token),
  );
});
test("empty source lists are explicit and do not fabricate media or episode data", async (t) => {
  setup(t);
  t.mock.method(globalThis, "fetch", async (url) =>
    url.includes("/auth/token")
      ? Response.json({ token })
      : Response.json({
          ok: true,
          title: "Bachelor Point",
          info: "No source links",
        }),
  );
  const response = await streamGET(request());
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.count, 0);
  assert.deepEqual(data.streams, []);
});
test("auth failure, lookup 404, malformed JSON and invalid queries have safe structured errors", async (t) => {
  setup(t);
  const mocked = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("secret issuer error", { status: 403 }),
  );
  let response = await statusGET();
  assert.equal(response.status, 200);
  const health = await response.json();
  assert.equal(health.tokenAvailable, false);
  assert.equal(health.ok, false);
  assert.ok(!JSON.stringify(health).includes("secret issuer error"));
  clearHamyraTokenCache();
  mocked.mock.mockImplementation(async (url) =>
    url.includes("/auth/token")
      ? Response.json({ token })
      : new Response("", { status: 404 }),
  );
  response = await streamGET(request());
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error.code, "TITLE_NOT_FOUND");
  mocked.mock.mockImplementation(async () => new Response("not json"));
  response = await streamGET(request());
  assert.equal(response.status, 502);
  const before = mocked.mock.callCount();
  assert.equal((await streamGET(request("slug=../bad"))).status, 400);
  assert.equal(mocked.mock.callCount(), before);
  assert.equal(OPTIONS().status, 204);
});
test("header configuration supports explicit API-key authentication without exposing tokens", async (t) => {
  setup(t);
  process.env.HAMYRA_AUTH_HEADER = "x-api-key";
  let headers;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.includes("/auth/token")) return Response.json({ token });
    headers = options.headers;
    return Response.json({ ok: true });
  });
  await authenticatedHamyraFetch(
    "https://edge.hamyra.xyz/mlbd/by-slug?slug=bachelor-point",
  );
  assert.equal(headers["x-api-key"], token);
  assert.ok(!headers.authorization);
});
