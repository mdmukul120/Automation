import { NextResponse } from "next/server";
import { dbConfigured, rpc } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Fire-and-forget view counter. */
export async function POST(request: Request) {
  if (!dbConfigured) return NextResponse.json({ ok: true, demo: true });

  let id = "";
  try {
    const body = (await request.json()) as { id?: string };
    id = String(body.id ?? "");
  } catch {
    return NextResponse.json({ ok: false, error: "bad-json" }, { status: 400 });
  }

  if (!/^[0-9a-fA-F-]{36}$/.test(id)) {
    return NextResponse.json({ ok: false, error: "bad-id" }, { status: 400 });
  }

  try {
    await rpc("expose_increment_view", { video_id: id });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ ok: false, error: (error as Error).message }, { status: 500 });
  }
}
