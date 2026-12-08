import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import VideoCard, { compactNumber } from "@/components/VideoCard";
import ShareRow from "@/components/ShareRow";
import ViewPing from "@/components/ViewPing";
import { categoryColor, embedOf, isDirectVideo, loadContent } from "@/lib/content";

// Render on demand so an update is visible immediately after /api/sync.
// The database read itself stays cached (tag: "content", 10 min).
export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ slug: string }> };

async function findVideo(slug: string) {
  const content = await loadContent();
  const video = content.videos.find((item) => item.slug === slug);
  return { video, content };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const { video } = await findVideo(slug);
  if (!video) return { title: "পাওয়া যায়নি" };

  const description =
    video.description?.slice(0, 160) ??
    `${video.title} — বিজ্ঞাপন ছাড়া সরাসরি দেখুন।`;

  return {
    title: video.title,
    description,
    alternates: { canonical: `/v/${video.slug}` },
    openGraph: {
      title: video.title,
      description,
      images: video.thumbnail_url ? [{ url: video.thumbnail_url }] : undefined,
      type: "article",
    },
  };
}

export default async function VideoPage({ params }: PageProps) {
  const { slug } = await params;
  const { video, content } = await findVideo(slug);
  if (!video) notFound();

  const embed = embedOf(video);
  const direct = isDirectVideo(video.video_url);
  const accent = categoryColor(video.category?.slug);
  const related = content.videos
    .filter((item) => item.id !== video.id)
    .sort((a, b) => {
      const sameA = a.category_id === video.category_id ? 1 : 0;
      const sameB = b.category_id === video.category_id ? 1 : 0;
      return sameB - sameA || b.view_count - a.view_count;
    })
    .slice(0, 4);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: video.title,
    description: video.description ?? video.title,
    thumbnailUrl: video.thumbnail_url ?? undefined,
    uploadDate: video.created_at,
    embedUrl: embed ?? undefined,
    contentUrl: video.video_url ?? undefined,
  };

  return (
    <article className="detail">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <ViewPing id={video.id} />

      <div className="crumbs">
        <Link href="/">হোম</Link>
        <span>/</span>
        {video.category ? <Link href={`/c/${video.category.slug}`}>{video.category.name}</Link> : <span>কনটেন্ট</span>}
      </div>

      <h1>{video.title}</h1>

      <div className="detailMeta">
        {video.category && (
          <Link href={`/c/${video.category.slug}`} className="chip" style={{ cursor: "pointer" }}>
            {video.category.emoji} {video.category.name}
          </Link>
        )}
        <span>👁 {compactNumber(video.view_count)} ভিউ</span>
        {video.duration && <span>⏱ {video.duration}</span>}
        {video.updated_at && (
          <span>
            🗓 {new Date(video.updated_at).toLocaleDateString("bn-BD", {
              year: "numeric",
              month: "short",
              day: "numeric",
            })}
          </span>
        )}
      </div>

      <div className="player">
        {embed ? (
          <iframe
            src={embed}
            title={video.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : direct ? (
          <video src={video.video_url ?? undefined} poster={video.thumbnail_url ?? undefined} controls playsInline preload="metadata" />
        ) : (
          <div
            className="playerFallback"
            style={{
              background: `radial-gradient(90% 120% at 30% 0%, ${accent}33, transparent 60%), linear-gradient(135deg, #1d1209, #0d0806)`,
            }}
          >
            <div className="big" aria-hidden>
              {video.category?.emoji ?? "✨"}
            </div>
            <div>
              <strong style={{ display: "block", fontSize: "1.05rem", marginBottom: 6 }}>
                কোনো অ্যাড নেই — সরাসরি লিংকে যান
              </strong>
              <p className="playerNote">
                এই আইটেমটির জন্য এমবেড প্লেয়ার নেই। নিচের বাটনে ক্লিক করলে সোর্স সরাসরি নতুন ট্যাবে খুলবে।
              </p>
            </div>
            {video.video_url && (
              <a className="btn" href={video.video_url} target="_blank" rel="noopener noreferrer">
                ▶ খুলুন
              </a>
            )}
          </div>
        )}
      </div>

      <ShareRow url={`/v/${video.slug}`} openUrl={video.video_url} />

      {video.description && <p className="prose">{video.description}</p>}

      {video.tags?.length ? (
        <div className="tagRow">
          {video.tags.map((tag) => (
            <span key={tag} className="tag">
              #{tag}
            </span>
          ))}
        </div>
      ) : null}

      {related.length > 0 && (
        <>
          <div className="sectionHead">
            <h2>আরও দেখুন</h2>
            {video.category && <Link href={`/c/${video.category.slug}`}>সব {video.category.name} →</Link>}
          </div>
          <div className="grid">
            {related.map((item) => (
              <VideoCard key={item.id} video={item} />
            ))}
          </div>
        </>
      )}
    </article>
  );
}
