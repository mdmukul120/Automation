import { BongoError } from "./bongo.mjs";
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
};
export function preflight() {
  return new Response(null, { status: 204, headers });
}
export function success(data) {
  return Response.json(data, { headers });
}
export function failure(error) {
  const known = error instanceof BongoError;
  return Response.json(
    {
      error: {
        code: known ? error.code : "INTERNAL_ERROR",
        message: known
          ? error.message
          : "Unable to complete the streaming request.",
      },
    },
    {
      status: known ? error.status : 500,
      headers: {
        ...headers,
        ...(error.status === 503 ? { "Retry-After": "60" } : {}),
      },
    },
  );
}
