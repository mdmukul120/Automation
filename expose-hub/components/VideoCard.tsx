import Link from "next/link";
import { categoryColor } from "@/lib/content";
import type { Video } from "@/lib/types";

export function compactNumber(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(value);
}

export default function VideoCard({ video, isNew = false }: { video: Video; isNew?: boolean }) {
  const emoji = video.category?.emoji ?? "✦";
  const accent = categoryColor(video.category?.slug);

  return (
    <Link href={`/v/${video.slug}`} className="card" prefetch={false}>
      <div className="cover">
        {video.thumbnail_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={video.thumbnail_url} alt={video.title} loading="lazy" decoding="async" />
        ) : (
          <div
            className="coverFallback"
            style={{
              background: `radial-gradient(120% 130% at 18% 0%, ${accent}44, transparent 62%), linear-gradient(135deg, #251711, #130c08)`,
            }}
            aria-hidden
          >
            {emoji}
          </div>
        )}
        <div className="coverShade" />
        {video.category && (
          <span className="pill">
            {emoji} {video.category.name}
          </span>
        )}
        {isNew && <span className="newBadge">নতুন</span>}
      </div>

      <div className="cardBody">
        <h3 className="cardTitle">{video.title}</h3>
        <div className="cardMeta">
          <span>👁 {compactNumber(video.view_count)}</span>
          {video.duration && <span>⏱ {video.duration}</span>}
          {video.tags?.length ? <span>#{video.tags[0]}</span> : null}
        </div>
      </div>
    </Link>
  );
}
