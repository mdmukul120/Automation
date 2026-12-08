import { NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { loadContent } from "@/lib/content";
import { isAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

async function authorized(request: Request) {
  // A signed-in admin can always force a refresh from the dashboard.
  if (await isAdmin().catch(() => false)) return true;
  const configured = process.env.SYNC_SECRET;
  // Vercel cron requests carry this header and are already authenticated by Vercel.
  if (request.headers.get("x-vercel-cron")) return true;
  if (!configured) return true;
  const header = request.headers.get("x-sync-token");
  const query = new URL(request.url).searchParams.get("token");
  return header === configured || query === configured;
}

async function run(request: Request) {
  if (!(await authorized(request))) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  // Drop cached reads, then rebuild straight from the database.
  revalidateTag("content", { expire: 0 });
  revalidatePath("/", "layout");

  const content = await loadContent();

  return NextResponse.json({
    ok: true,
    syncedAt: new Date().toISOString(),
    source: content.source,
    counts: {
      videos: content.videos.length,
      categories: content.categories.length,
      tutorials: content.tutorials.length,
      links: content.links.length,
    },
  });
}

export async function POST(request: Request) {
  return run(request);
}

export async function GET(request: Request) {
  return run(request);
}
