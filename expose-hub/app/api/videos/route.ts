import { NextResponse } from "next/server";
import { loadContent } from "@/lib/content";

export const dynamic = "force-dynamic";

/** Polled by the client every minute — cheap, cached payload. */
export async function GET() {
  const { videos, categories } = await loadContent();

  return NextResponse.json(
    {
      count: videos.length,
      videos,
      categories,
      generatedAt: new Date().toISOString(),
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
      },
    },
  );
}
