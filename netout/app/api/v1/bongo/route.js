import { BongoError, bongoPage, getBongoPage } from "../../../../lib/bongo.mjs";
export const dynamic = "force-dynamic";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "X-Content-Type-Options": "nosniff",
};
export function OPTIONS() {
  return new Response(null, { status: 204, headers: cors });
}
export async function GET(request) {
  try {
    const page = bongoPage(new URL(request.url).searchParams);
    return Response.json(await getBongoPage(page), {
      headers: {
        ...cors,
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
      },
    });
  } catch (error) {
    const known = error instanceof BongoError;
    return Response.json(
      {
        error: {
          code: known ? error.code : "INTERNAL_ERROR",
          message: known
            ? error.message
            : "Unable to load the Bongo collection.",
        },
      },
      {
        status: known ? error.status : 500,
        headers: {
          ...cors,
          "Cache-Control": "no-store",
          ...(error.status === 503 ? { "Retry-After": "60" } : {}),
        },
      },
    );
  }
}
