import { dbConfigured, sb } from "./db";
import type { Content, HubLink, Tutorial, Video } from "./types";

/** seconds a cached read may live — the site refreshes itself this often */
export const CONTENT_REVALIDATE = Number(process.env.CONTENT_REVALIDATE_SECONDS ?? 600);

const VIDEO_SELECT = "*,category:expose_categories(name,slug,emoji)";

/**
 * Demo catalogue, used when Supabase is not configured yet (local dev / first run).
 * Everything here is public-domain material on the Internet Archive.
 */
function demoContent(): Content {
  const now = new Date().toISOString();
  const cats = [
    { id: "c1", slug: "movies", name: "Movies", emoji: "🎬", accent: "#ff9f43", sort_order: 0 },
    { id: "c2", slug: "cartoons", name: "Cartoons", emoji: "🎨", accent: "#ff6b6b", sort_order: 1 },
    { id: "c3", slug: "film-noir", name: "Film Noir", emoji: "🕵️", accent: "#9b8cff", sort_order: 2 },
    { id: "c4", slug: "sci-fi", name: "Sci-Fi", emoji: "🛸", accent: "#4dd4ac", sort_order: 3 },
    { id: "c5", slug: "classics", name: "Classics", emoji: "📽️", accent: "#ffd166", sort_order: 4 },
  ];
  const demoVideos: Video[] = [
    {
      id: "d1",
      slug: "public-domain-feature-films",
      title: "Public Domain Feature Films",
      description:
        "ডেমো আইটেম — Internet Archive-এর feature_films কালেকশন। /admin থেকে নিজের কনটেন্ট দিয়ে বদলে নিন।",
      thumbnail_url: null,
      video_url: "https://archive.org/details/feature_films",
      embed_url: null,
      category_id: "c1",
      tags: ["archive.org", "public domain"],
      duration: null,
      is_active: true,
      sort_order: 0,
      view_count: 1284,
      created_at: now,
      updated_at: now,
      category: { name: "Movies", slug: "movies", emoji: "🎬" },
    },
    {
      id: "d2",
      slug: "classic-cartoons",
      title: "Classic Cartoons",
      description: "ডেমো আইটেম — classic_cartoons কালেকশন, সবার জন্য উন্মুক্ত কার্টুন।",
      thumbnail_url: null,
      video_url: "https://archive.org/details/classic_cartoons",
      embed_url: null,
      category_id: "c2",
      tags: ["animation", "public domain"],
      duration: null,
      is_active: true,
      sort_order: 1,
      view_count: 942,
      created_at: now,
      updated_at: now,
      category: { name: "Cartoons", slug: "cartoons", emoji: "🎨" },
    },
    {
      id: "d3",
      slug: "film-noir-collection",
      title: "Film Noir Collection",
      description: "ডেমো আইটেম — film_noir কালেকশন।",
      thumbnail_url: null,
      video_url: "https://archive.org/details/film_noir",
      embed_url: null,
      category_id: "c3",
      tags: ["noir"],
      duration: null,
      is_active: true,
      sort_order: 2,
      view_count: 611,
      created_at: now,
      updated_at: now,
      category: { name: "Film Noir", slug: "film-noir", emoji: "🕵️" },
    },
    {
      id: "d4",
      slug: "science-fiction-classics",
      title: "Science Fiction Classics",
      description: "ডেমো আইটেম — SciFi_Horror কালেকশন।",
      thumbnail_url: null,
      video_url: "https://archive.org/details/SciFi_Horror",
      embed_url: null,
      category_id: "c4",
      tags: ["sci-fi"],
      duration: null,
      is_active: true,
      sort_order: 3,
      view_count: 458,
      created_at: now,
      updated_at: now,
      category: { name: "Sci-Fi", slug: "sci-fi", emoji: "🛸" },
    },
    {
      id: "d5",
      slug: "silent-films",
      title: "Silent Films",
      description: "ডেমো আইটেম — silent_films কালেকশন।",
      thumbnail_url: null,
      video_url: "https://archive.org/details/silent_films",
      embed_url: null,
      category_id: "c5",
      tags: ["silent"],
      duration: null,
      is_active: true,
      sort_order: 4,
      view_count: 327,
      created_at: now,
      updated_at: now,
      category: { name: "Classics", slug: "classics", emoji: "📽️" },
    },
    {
      id: "d6",
      slug: "prelinger-archives",
      title: "Prelinger Archives",
      description: "ডেমো আইটেম — ঐতিহাসিক ফুটেজ ও অ্যাড আর্কাইভ।",
      thumbnail_url: null,
      video_url: "https://archive.org/details/prelinger",
      embed_url: null,
      category_id: "c5",
      tags: ["archive"],
      duration: null,
      is_active: true,
      sort_order: 5,
      view_count: 214,
      created_at: now,
      updated_at: now,
      category: { name: "Classics", slug: "classics", emoji: "📽️" },
    },
  ];

  const demoLinks: HubLink[] = [
    {
      id: "l1",
      title: "Internet Archive",
      description: "ফ্রি ও লিগ্যাল ফিল্ম, বই আর অডিও",
      icon: "🏛️",
      url: "https://archive.org",
      sort_order: 0,
      is_active: true,
      created_at: now,
    },
    {
      id: "l2",
      title: "Telegram চ্যানেল",
      description: "নতুন কনটেন্টের আপডেট",
      icon: "📣",
      url: "https://t.me/",
      sort_order: 1,
      is_active: true,
      created_at: now,
    },
  ];

  return {
    videos: demoVideos,
    categories: cats,
    tutorials: [] as Tutorial[],
    links: demoLinks,
    source: "demo",
  };
}

export async function loadContent(): Promise<Content> {
  if (!dbConfigured) return demoContent();

  try {
    const opts = { revalidate: CONTENT_REVALIDATE, tags: ["content"] };
    const [videos, categories, tutorials, links] = await Promise.all([
      sb<Video[]>(`expose_videos?select=${encodeURIComponent(VIDEO_SELECT)}&is_active=eq.true&order=sort_order.asc,created_at.desc`, opts),
      sb<Content["categories"]>("expose_categories?select=*&order=sort_order.asc,name.asc", opts),
      sb<Tutorial[]>("expose_tutorials?select=*&is_active=eq.true&order=sort_order.asc,created_at.desc", opts),
      sb<HubLink[]>("expose_links?select=*&is_active=eq.true&order=sort_order.asc", opts),
    ]);

    return {
      videos: videos ?? [],
      categories: categories ?? [],
      tutorials: tutorials ?? [],
      links: links ?? [],
      source: "supabase",
    };
  } catch (error) {
    console.error("[expose-hub] content read failed:", (error as Error).message);
    return demoContent();
  }
}

export function categoryColor(slug: string | undefined, fallback = "#ffb038") {
  if (!slug) return fallback;
  let hash = 0;
  for (let i = 0; i < slug.length; i += 1) hash = (hash * 31 + slug.charCodeAt(i)) % 360;
  return `hsl(${hash} 70% 62%)`;
}

export function embedOf(video: Video): string | null {
  if (video.embed_url) return video.embed_url;
  const url = video.video_url;
  if (!url) return null;
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{6,})/);
  if (yt) return `https://www.youtube.com/embed/${yt[1]}`;
  const vimeo = url.match(/vimeo\.com\/(\d+)/);
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}`;
  if (/archive\.org\/details\//.test(url)) return url.replace("/details/", "/embed/");
  if (/\.(mp4|webm|ogv|m3u8)(\?|$)/i.test(url)) return null;
  return null;
}

export function isDirectVideo(url: string | null) {
  return Boolean(url && /\.(mp4|webm|ogv|m3u8)(\?|$)/i.test(url));
}
