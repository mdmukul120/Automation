import { NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { isAdmin } from "@/lib/auth";
import { dbConfigured, sb } from "@/lib/db";
import { slugify, uniqueSlug } from "@/lib/slug";

export const dynamic = "force-dynamic";

const TABLES: Record<string, string> = {
  videos: "expose_videos",
  categories: "expose_categories",
  tutorials: "expose_tutorials",
  links: "expose_links",
};

const FIELDS: Record<string, string[]> = {
  videos: [
    "title",
    "description",
    "thumbnail_url",
    "video_url",
    "embed_url",
    "category_id",
    "tags",
    "duration",
    "is_active",
    "sort_order",
  ],
  categories: ["name", "emoji", "accent", "sort_order"],
  tutorials: ["title", "description", "thumbnail_url", "embed_content", "link_url", "is_active", "sort_order"],
  links: ["title", "description", "icon", "url", "is_active", "sort_order"],
};

type Params = { params: Promise<{ entity: string }> };

function guard(entity: string) {
  const table = TABLES[entity];
  const fields = FIELDS[entity];
  return table && fields ? { table, fields } : null;
}

function clean(fields: string[], input: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const field of fields) {
    if (!(field in input)) continue;
    let value = input[field];
    if (field === "tags") {
      value = Array.isArray(value)
        ? value.map(String)
        : String(value ?? "")
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean);
    }
    if (field === "sort_order") value = Number(value) || 0;
    if (field === "is_active") value = value !== false && value !== "false";
    if (typeof value === "string" && value.trim() === "") value = null;
    if (field === "category_id" && (value === null || value === "none")) value = null;
    out[field] = value;
  }
  return out;
}

export async function GET(_request: Request, { params }: Params) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { entity } = await params;
  const target = guard(entity);
  if (!target) return NextResponse.json({ error: "unknown-entity" }, { status: 404 });
  if (!dbConfigured) return NextResponse.json({ rows: [], demo: true });

  const rows = await sb<unknown[]>(`${target.table}?select=*&order=sort_order.asc,created_at.desc`, {
    noStore: true,
  });
  return NextResponse.json({ rows });
}

export async function POST(request: Request, { params }: Params) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { entity } = await params;
  const target = guard(entity);
  if (!target) return NextResponse.json({ error: "unknown-entity" }, { status: 404 });
  if (!dbConfigured) return NextResponse.json({ error: "supabase-not-configured" }, { status: 503 });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const payload = clean(target.fields, body);

  if (entity === "videos") {
    if (!payload.title) return NextResponse.json({ error: "title-required" }, { status: 400 });
    const taken = await sb<{ slug: string }[]>("expose_videos?select=slug", { noStore: true });
    payload.slug = uniqueSlug(String(payload.title), new Set((taken ?? []).map((row) => row.slug)));
  }
  if (entity === "categories") {
    if (!payload.name) return NextResponse.json({ error: "name-required" }, { status: 400 });
    payload.slug = slugify(String(payload.name));
  }

  const rows = await sb<unknown[]>(target.table, { method: "POST", body: payload, noStore: true });
  revalidate();
  return NextResponse.json({ ok: true, rows });
}

export async function PATCH(request: Request, { params }: Params) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { entity } = await params;
  const target = guard(entity);
  if (!target) return NextResponse.json({ error: "unknown-entity" }, { status: 404 });
  if (!dbConfigured) return NextResponse.json({ error: "supabase-not-configured" }, { status: 503 });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const id = String(body.id ?? "");
  if (!id) return NextResponse.json({ error: "id-required" }, { status: 400 });

  const payload = clean(target.fields, body);
  if (entity === "videos" || entity === "tutorials") payload.updated_at = new Date().toISOString();

  const rows = await sb<unknown[]>(`${target.table}?id=eq.${id}`, {
    method: "PATCH",
    body: payload,
    noStore: true,
  });
  revalidate();
  return NextResponse.json({ ok: true, rows });
}

export async function DELETE(request: Request, { params }: Params) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { entity } = await params;
  const target = guard(entity);
  if (!target) return NextResponse.json({ error: "unknown-entity" }, { status: 404 });
  if (!dbConfigured) return NextResponse.json({ error: "supabase-not-configured" }, { status: 503 });

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id-required" }, { status: 400 });

  await sb(`${target.table}?id=eq.${id}`, { method: "DELETE", noStore: true });
  revalidate();
  return NextResponse.json({ ok: true });
}

/** The public pages read through the Next data cache — refresh it after every write. */
function revalidate() {
  revalidateTag("content", { expire: 0 });
  revalidatePath("/", "layout");
}
