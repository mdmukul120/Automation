import BongoGallery from "../../components/BongoGallery";
export const metadata = {
  title: "Bongo — NetOut",
  description:
    "Explore the Bongo collection from Hamyra MLBD: movies, series, posters, languages and quality details.",
};
export default async function Bongo({ searchParams }) {
  const query = await searchParams;
  const page =
    /^[1-9]\d{0,3}$/.test(query.page || "1") && Number(query.page || 1) <= 1000
      ? Number(query.page || 1)
      : 1;
  return <BongoGallery page={page} />;
}
