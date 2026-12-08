"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import VideoCard from "./VideoCard";
import type { Category, Video } from "@/lib/types";

type SortKey = "new" | "views" | "az";

const SORTS: { key: SortKey; label: string }[] = [
  { key: "new", label: "নতুন আগে" },
  { key: "views", label: "জনপ্রিয়" },
  { key: "az", label: "ক → ঞ" },
];

function signature(videos: Video[]) {
  return videos.map((video) => `${video.id}:${video.view_count}:${video.updated_at ?? ""}`).join("|");
}

export default function Feed({
  initialVideos,
  categories,
  pollSeconds = 60,
}: {
  initialVideos: Video[];
  categories: Category[];
  pollSeconds?: number;
}) {
  const [videos, setVideos] = useState<Video[]>(initialVideos);
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("all");
  const [sort, setSort] = useState<SortKey>("new");
  const [freshIds, setFreshIds] = useState<Set<string>>(new Set());
  const [lastSync, setLastSync] = useState<string | null>(null);

  const knownIds = useRef(new Set(initialVideos.map((video) => video.id)));
  const currentSignature = useRef(signature(initialVideos));

  /* auto-refresh: anything added to the source shows up here without a reload */
  useEffect(() => {
    if (!pollSeconds) return;
    let cancelled = false;

    const tick = async () => {
      try {
        const res = await fetch("/api/videos", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { videos?: Video[] };
        if (cancelled || !Array.isArray(data.videos)) return;

        const incoming = data.videos;
        const nextSignature = signature(incoming);
        if (nextSignature === currentSignature.current) {
          setLastSync(new Date().toISOString());
          return;
        }

        const added = incoming.filter((video) => !knownIds.current.has(video.id));
        currentSignature.current = nextSignature;
        incoming.forEach((video) => knownIds.current.add(video.id));
        setVideos(incoming);
        setLastSync(new Date().toISOString());
        if (added.length) {
          setFreshIds((prev) => {
            const next = new Set(prev);
            added.forEach((video) => next.add(video.id));
            return next;
          });
        }
      } catch {
        /* offline — keep showing what we have */
      }
    };

    const timer = setInterval(tick, pollSeconds * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [pollSeconds]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    videos.forEach((video) => {
      const slug = video.category?.slug ?? "other";
      map.set(slug, (map.get(slug) ?? 0) + 1);
    });
    return map;
  }, [videos]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = videos.filter((video) => {
      const matchesCategory =
        activeCategory === "all" || (video.category?.slug ?? "other") === activeCategory;
      if (!matchesCategory) return false;
      if (!needle) return true;
      const haystack = [video.title, video.description ?? "", ...(video.tags ?? [])]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });

    if (sort === "views") return [...filtered].sort((a, b) => b.view_count - a.view_count);
    if (sort === "az") return [...filtered].sort((a, b) => a.title.localeCompare(b.title, "bn"));
    return filtered;
  }, [videos, query, activeCategory, sort]);

  return (
    <section>
      <div className="controls">
        <div className="searchRow">
          <div className="searchBox">
            <span aria-hidden>🔍</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="কনটেন্ট খুঁজুন… (টাইটেল, ট্যাগ, বর্ণনা)"
              aria-label="খুঁজুন"
            />
          </div>
          <div className="sortGroup" role="group" aria-label="সাজান">
            {SORTS.map((item) => (
              <button
                key={item.key}
                type="button"
                data-active={sort === item.key}
                onClick={() => setSort(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="chips" role="tablist" aria-label="ক্যাটাগরি">
          <button
            type="button"
            className="chip"
            data-active={activeCategory === "all"}
            onClick={() => setActiveCategory("all")}
          >
            <i>🌐</i> সব <b>{videos.length}</b>
          </button>
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              className="chip"
              data-active={activeCategory === category.slug}
              onClick={() => setActiveCategory(category.slug)}
            >
              {category.emoji && <i>{category.emoji}</i>}
              {category.name}
              <b>{counts.get(category.slug) ?? 0}</b>
            </button>
          ))}
        </div>
      </div>

      <div className="resultLine">
        <span>
          {visible.length}টি কনটেন্ট
          {query ? ` — “${query}”` : ""}
        </span>
        <span className="liveDot" title={lastSync ? `সর্বশেষ চেক: ${lastSync}` : undefined}>
          লাইভ সিঙ্ক চালু
        </span>
      </div>

      {visible.length === 0 ? (
        <div className="empty">
          <b>কিছু পাওয়া যায়নি</b>
          অন্য কিছু লিখে দেখুন, বা অ্যাডমিন প্যানেল থেকে নতুন কনটেন্ট যোগ করুন।
        </div>
      ) : (
        <div className="grid">
          {visible.map((video) => (
            <VideoCard key={video.id} video={video} isNew={freshIds.has(video.id)} />
          ))}
        </div>
      )}
    </section>
  );
}
