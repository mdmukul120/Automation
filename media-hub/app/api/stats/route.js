import { apiDriver, readIndex } from '@/lib/api-data.mjs';

export const runtime = 'nodejs';

export async function GET() {
  const index = await readIndex();
  return Response.json(
    {
      ok: true,
      driver: apiDriver(),
      generated_at: index.generated_at,
      totals: index.totals || null,
      runs: index.runs || [],
    },
    { headers: { 'cache-control': 'no-store' } },
  );
}
