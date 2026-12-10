import { getCatalog } from "../../lib/catalog.mjs";
import Cinema from "../../components/Cinema";
import { notFound } from "next/navigation";
export default async function Page({ params, searchParams }) {
  const { route = [] } = await params;
  const query = await searchParams;
  const simple = [
    "home",
    "browse",
    "movies",
    "shows",
    "anime",
    "new",
    "my-list",
  ];
  if (
    route.length &&
    !(route.length === 1 && simple.includes(route[0])) &&
    !(
      route.length === 3 &&
      ["title", "watch"].includes(route[0]) &&
      ["movie", "tv"].includes(route[1]) &&
      /^\d+$/.test(route[2])
    )
  )
    notFound();
  const positive = (value, max) =>
    Math.max(1, Math.min(max, Math.floor(Number(value) || 1)));
  return (
    <Cinema
      catalog={getCatalog()}
      route={route}
      initialSeason={positive(query.season, 1000)}
      initialEpisode={positive(query.episode, 10000)}
    />
  );
}
