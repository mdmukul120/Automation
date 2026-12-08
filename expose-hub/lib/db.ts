/**
 * Tiny PostgREST client — no SDK, no extra dependency, works on the Node and Edge runtimes.
 * The service-role key is only ever read on the server.
 */

const SUPABASE_URL = (
  process.env.SUPABASE_URL ??
  process.env.EXPOSE_SUPABASE_URL ??
  ""
).replace(/\/$/, "");

const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ??
  process.env.SUPABASE_KEY ??
  process.env.SUPABASE_ANON_KEY ??
  "";

export const dbConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

type SbOptions = {
  /** seconds the response may be cached by the Next data cache */
  revalidate?: number;
  /** cache tags, used for on-demand revalidation from /api/sync */
  tags?: string[];
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  /** do not cache at all */
  noStore?: boolean;
};

export async function sb<T>(path: string, options: SbOptions = {}): Promise<T> {
  if (!dbConfigured) throw new Error("supabase-not-configured");

  const url = `${SUPABASE_URL}/rest/v1/${path.replace(/^\//, "")}`;
  const init: RequestInit & { next?: { revalidate?: number; tags?: string[] } } = {
    method: options.method ?? "GET",
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(options.method && options.method !== "GET"
        ? { Prefer: "return=representation,resolution=merge-duplicates" }
        : {}),
      ...options.headers,
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    cache: options.noStore ? "no-store" : undefined,
  };

  if (!options.noStore) {
    init.next = { revalidate: options.revalidate ?? 600, tags: options.tags ?? ["content"] };
  }

  const res = await fetch(url, init);
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`supabase ${res.status}: ${detail.slice(0, 300)}`);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  return sb<T>(`rpc/${fn}`, { method: "POST", body: args, noStore: true });
}
