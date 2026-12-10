import { notFound } from "next/navigation";
import BongoWatch from "../../../../components/BongoWatch";
export const metadata = { title: "Bongo player — NetOut" };
export default async function Page({ params }) {
  const { slug } = await params;
  if (!/^[a-z0-9][a-z0-9-]{0,159}$/.test(slug)) notFound();
  return <BongoWatch slug={slug} />;
}
