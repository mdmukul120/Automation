import type { MetadataRoute } from "next";
import { loadContent } from "@/lib/content";

export const revalidate = 600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://expose-hub.vercel.app").replace(/\/$/, "");
  const { videos, categories } = await loadContent();

  const staticPages: MetadataRoute.Sitemap = ["", "/tutorials", "/links", "/about"].map((path) => ({
    url: `${base}${path}`,
    lastModified: new Date(),
    changeFrequency: "daily",
    priority: path === "" ? 1 : 0.6,
  }));

  return [
    ...staticPages,
    ...categories.map((category) => ({
      url: `${base}/c/${category.slug}`,
      lastModified: new Date(),
      changeFrequency: "daily" as const,
      priority: 0.7,
    })),
    ...videos.map((video) => ({
      url: `${base}/v/${video.slug}`,
      lastModified: new Date(video.updated_at ?? video.created_at),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
  ];
}
