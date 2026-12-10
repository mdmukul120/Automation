import { safeUrl } from "./sources.mjs";
export async function metadata(path) {
  const token = process.env.TMDB_READ_TOKEN;
  const [pathname, query = ""] = path.split("?");
  const urls = token
    ? [`https://api.themoviedb.org/3/${path}`]
    : [
        `https://db.hls.lol/3/${path}`,
        `https://api.cinewave.qzz.io/api/tmdb?path=${encodeURIComponent("/" + pathname)}&query=${encodeURIComponent(query ? "?" + query : "")}`,
      ];
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        next: { revalidate: 3600 },
        signal: AbortSignal.timeout(5000),
        redirect: "error",
      });
      if (res.ok) return await res.json();
    } catch {}
  }
  throw Error("Metadata service is temporarily unavailable");
}
export async function playback(type, id, season = 1, episode = 1) {
  const sources = [
    {
      name: "Vidrift",
      kind: "embed",
      url:
        type === "movie"
          ? `https://embed.vidrift.net/embed/movie/${id}?exit=1`
          : `https://embed.vidrift.net/embed/tv/${id}/${season}/${episode}?exit=1`,
    },
    {
      name: "Vidout",
      kind: "embed",
      url:
        type === "movie"
          ? `https://vidout.pages.dev/movie/${id}`
          : `https://vidout.pages.dev/tv/${id}/S${season}/E${episode}`,
    },
  ];
  let resolved = false;
  try {
    const path =
      type === "movie" ? `hls/movie/${id}` : `hls/tv/${id}/S${season}.json`;
    const response = await fetch(
      `https://api.github.com/repos/Watchout2025/api/contents/${path}`,
      {
        headers: { Accept: "application/vnd.github.raw+json" },
        next: { revalidate: 900 },
        signal: AbortSignal.timeout(6000),
        redirect: "error",
      },
    );
    if (response.ok) {
      const key =
        type === "movie"
          ? (await response.text()).trim()
          : (await response.json())[episode];
      const url = safeUrl(key);
      if (url) {
        sources.unshift({
          name: "Source link",
          kind: /\.(mp4|m3u8)(\?|$)/i.test(url) ? "video" : "embed",
          url,
        });
        resolved = true;
      }
    }
  } catch {}
  return {
    type,
    id,
    season: type === "tv" ? season : null,
    episode: type === "tv" ? episode : null,
    sources,
    resolved,
    verified: false,
    notice:
      "Third-party links from the supplied site. Availability, rights and safety are not verified. No media is hosted here.",
  };
}
