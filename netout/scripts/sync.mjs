import { sources, normalize } from "../lib/sources.mjs";
import { writeFile, readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
const target = new URL("../data/catalog.json", import.meta.url);
let previous = { sections: [] };
try {
  previous = JSON.parse(await readFile(target, "utf8"));
} catch {}
async function get(repo, path) {
  if (process.env.SYNC_USE_GH === "1")
    return JSON.parse(
      execFileSync(
        "gh",
        [
          "api",
          `repos/${repo}/contents/${path}`,
          "-H",
          "Accept: application/vnd.github.raw+json",
        ],
        { maxBuffer: 25 * 1024 * 1024 },
      ).toString(),
    );
  const res = await fetch(
    `https://api.github.com/repos/${repo}/contents/${path}`,
    {
      headers: {
        Accept: "application/vnd.github.raw+json",
        ...(process.env.GITHUB_TOKEN
          ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }
          : {}),
      },
      signal: AbortSignal.timeout(30000),
    },
  );
  if (!res.ok) throw Error(`GitHub ${res.status}`);
  return res.json();
}
const sections = [];
let failed = 0;
for (const source of [
  ...sources,
  {
    slug: "latest",
    title: "New & hot",
    repo: "Watchout2025/api",
    path: "latest.json",
  },
]) {
  try {
    const raw = await get(source.repo, source.path);
    if (!Array.isArray(raw)) throw Error("Expected array");
    const seen = new Set();
    const items = raw
      .map((x) => normalize(x, source.slug))
      .filter((x) => x && !seen.has(x.key) && seen.add(x.key));
    if (!items.length) throw Error("Empty collection");
    sections.push({ ...source, items, syncedAt: new Date().toISOString() });
    console.log(source.slug, items.length);
  } catch (error) {
    failed++;
    const old = previous.sections.find((s) => s.slug === source.slug);
    if (old) sections.push(old);
    console.error(source.slug, error.message);
  }
}
if (failed === sources.length + 1)
  throw Error("All sources failed; snapshot unchanged");
await writeFile(
  target,
  JSON.stringify({ updatedAt: new Date().toISOString(), sections }),
);
if (failed) process.exitCode = 1;
