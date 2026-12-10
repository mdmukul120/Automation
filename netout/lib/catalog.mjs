import catalog from "../data/catalog.json" with { type: "json" };
export function getCatalog() {
  return catalog;
}
export function allItems() {
  const map = new Map();
  for (const section of catalog.sections)
    for (const item of section.items) {
      if (!map.has(item.key)) map.set(item.key, { ...item, sections: [] });
      map.get(item.key).sections.push(section.slug);
    }
  return [...map.values()];
}
export function findItem(type, id) {
  return allItems().find((x) => x.type === type && x.id === String(id));
}
export function queryItems(params) {
  const page = Number(params.get("page") || 1),
    limit = Number(params.get("limit") || 24);
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 10000 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  )
    throw Error("page must be 1–10000 and limit must be 1–100");
  const type = params.get("type"),
    section = params.get("section"),
    q = (params.get("q") || "").trim().toLocaleLowerCase();
  if (type && !["movie", "tv"].includes(type))
    throw Error("type must be movie or tv");
  if (section && !catalog.sections.some((x) => x.slug === section))
    throw Error("Unknown section");
  let items = allItems().filter(
    (x) =>
      (!type || x.type === type) &&
      (!section || x.sections.includes(section)) &&
      (!q || x.title.toLocaleLowerCase().includes(q)),
  );
  if (params.get("sort") === "title")
    items.sort((a, b) => a.title.localeCompare(b.title));
  if (params.get("sort") === "year")
    items.sort((a, b) => Number(b.year) - Number(a.year));
  return {
    results: items.slice((page - 1) * limit, page * limit),
    page,
    limit,
    total: items.length,
    totalPages: Math.ceil(items.length / limit),
    updatedAt: catalog.updatedAt,
  };
}
