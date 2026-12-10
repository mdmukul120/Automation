export const sources = [
  ["hollywood", "Hollywood movies", "movies/hollywood.json"],
  ["bollywood", "Bollywood movies", "movies/bollywood.json"],
  ["korean", "Korean dramas", "tv/korean.json"],
  ["anime", "Anime", "anime.json"],
  ["us-tv", "TV shows", "tv/us.json"],
  ["south", "South Indian cinema", "south.json"],
  ["chinese", "Chinese dramas", "tv/china.json"],
  ["marvel", "Marvel universe", "mcu.json"],
  ["animation", "Animation & family", "animation.json"],
  ["indian-tv", "Indian TV shows", "indianTv.json"],
  ["documentaries", "Documentaries", "docTv.json"],
  ["wwe", "WWE", "wwe.json"],
].map(([slug, title, path]) => ({
  slug,
  title,
  path,
  repo: "Watchout2025/RPM-Title-Fixer",
}));
export function safeUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password
      ? u.href
      : null;
  } catch {
    return null;
  }
}
export function normalize(item, section) {
  const id = String(item.id || "");
  if (!/^\d+$/.test(id) || !item.title) return null;
  const type = (item.mediaType || item.type) === "tv" ? "tv" : "movie";
  return {
    id,
    key: `${type}-${id}`,
    type,
    title: String(item.title).slice(0, 300),
    poster: safeUrl(item.poster),
    backdrop: safeUrl(item.backdrop),
    year: String(
      item.year || String(item.title).match(/\((\d{4})\)/)?.[1] || "",
    ),
    section,
    updatedAt: item.updatedAt || null,
  };
}
