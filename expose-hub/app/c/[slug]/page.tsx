import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import VideoCard from "@/components/VideoCard";
import { loadContent } from "@/lib/content";

// Render on demand so an update is visible immediately after /api/sync.
// The database read itself stays cached (tag: "content", 10 min).
export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const { categories } = await loadContent();
  const category = categories.find((item) => item.slug === slug);
  return {
    title: category ? `${category.name} — সব কনটেন্ট` : "ক্যাটাগরি",
    description: category ? `${category.name} ক্যাটাগরির সব কনটেন্ট, বিজ্ঞাপন ছাড়া।` : undefined,
    alternates: { canonical: `/c/${slug}` },
  };
}

export default async function CategoryPage({ params }: PageProps) {
  const { slug } = await params;
  const { categories, videos } = await loadContent();
  const category = categories.find((item) => item.slug === slug);
  if (!category) notFound();

  const items = videos.filter((video) => (video.category?.slug ?? "other") === slug);

  return (
    <section style={{ paddingTop: 40 }}>
      <div className="crumbs">
        <Link href="/">হোম</Link>
        <span>/</span>
        <span>{category.name}</span>
      </div>

      <h1 style={{ fontSize: "clamp(1.7rem,4vw,2.6rem)", letterSpacing: "-0.03em", margin: "0 0 8px" }}>
        {category.emoji} {category.name}
      </h1>
      <p style={{ color: "var(--muted)", marginTop: 0 }}>{items.length}টি কনটেন্ট — সবকিছু সরাসরি খোলা।</p>

      {items.length === 0 ? (
        <div className="empty" style={{ marginTop: 24 }}>
          <b>এই ক্যাটাগরিতে এখনো কিছু নেই</b>
          অ্যাডমিন প্যানেল থেকে যোগ করলেই এখানে দেখা যাবে।
        </div>
      ) : (
        <div className="grid" style={{ marginTop: 22, paddingBottom: 40 }}>
          {items.map((video) => (
            <VideoCard key={video.id} video={video} />
          ))}
        </div>
      )}
    </section>
  );
}
