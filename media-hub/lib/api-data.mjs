// Shared read path used by the Next.js API routes and the crawler.
// Reads whichever store is configured (Supabase in production, JSON locally).

import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { driverName, rowToItem } from './storage.mjs';

const DATA_DIR = process.env.MEDIA_DATA_DIR || path.join(process.cwd(), 'data');

let supabaseClient;
function supabase() {
  if (!supabaseClient) {
    supabaseClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY, {
      auth: { persistSession: false },
    });
  }
  return supabaseClient;
}

export function apiDriver() {
  return driverName();
}

export async function readIndex() {
  if (apiDriver() === 'supabase') {
    const [{ data: sections, error }, { data: runs }] = await Promise.all([
      supabase().from('mh_sections').select('*').order('name'),
      supabase().from('mh_crawl_runs').select('*').order('started_at', { ascending: false }).limit(10),
    ]);
    if (error) throw new Error(error.message);
    const mapped = (sections || []).map((s) => ({
      slug: s.slug,
      name: s.name,
      source: s.source || null,
      url: s.url,
      item_count: s.item_count || 0,
      with_links: s.with_links || 0,
      last_crawled: s.last_crawled,
    }));
    return {
      generated_at:
        (sections || []).reduce(
          (latest, s) => (s.updated_at && (!latest || s.updated_at > latest) ? s.updated_at : latest),
          null,
        ) || null,
      base_url:
        (sections || []).find((s) => s.source === 'archive') ? 'https://archive.org' : process.env.SITE_BASE_URL || null,
      sections: mapped,
      totals: {
        sections: mapped.length,
        items: mapped.reduce((n, s) => n + (s.item_count || 0), 0),
        with_links: mapped.reduce((n, s) => n + (s.with_links || 0), 0),
      },
      runs: runs || [],
    };
  }
  try {
    return JSON.parse(await fs.readFile(path.join(DATA_DIR, 'index.json'), 'utf8'));
  } catch {
    return { generated_at: null, sections: [], runs: [] };
  }
}

const PAGE_SIZE = 1000;

export async function readSection(slug) {
  if (apiDriver() === 'supabase') {
    // PostgREST caps a single response, so page through the section.
    const out = [];
    for (let from = 0; from < 50000; from += PAGE_SIZE) {
      const { data, error } = await supabase()
        .from('mh_items')
        .select('*')
        .eq('section', slug)
        .order('last_seen', { ascending: false })
        .range(from, from + PAGE_SIZE - 1);
      if (error) throw new Error(error.message);
      out.push(...(data || []).map(rowToItem));
      if (!data || data.length < PAGE_SIZE) break;
    }
    return out;
  }
  try {
    const file = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'items', `${slug}.json`), 'utf8'));
    return file.items || [];
  } catch {
    return [];
  }
}

export async function readItem(id) {
  if (apiDriver() === 'supabase') {
    const { data, error } = await supabase().from('mh_items').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(error.message);
    return data ? rowToItem(data) : null;
  }
  let files = [];
  try {
    files = await fs.readdir(path.join(DATA_DIR, 'items'));
  } catch {
    return null;
  }
  for (const f of files) {
    if (!f.endsWith('.json')) continue;
    try {
      const file = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'items', f), 'utf8'));
      const hit = (file.items || []).find((i) => i.id === id);
      if (hit) return hit;
    } catch {
      /* ignore */
    }
  }
  return null;
}

export async function searchAll(query, { section, kind, limit = 40 } = {}) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const index = await readIndex();
  const sections = section ? index.sections.filter((s) => s.slug === section) : index.sections;
  const results = [];
  for (const s of sections) {
    const items = await readSection(s.slug);
    for (const item of items) {
      if (!item.title?.toLowerCase().includes(q) && !(item.links || []).some((l) => l.url.toLowerCase().includes(q))) continue;
      if (kind && !(item.links || []).some((l) => l.kind === kind)) continue;
      results.push(item);
      if (results.length >= limit * 4) break;
    }
  }
  return results
    .sort((a, b) => String(b.last_seen).localeCompare(String(a.last_seen)))
    .slice(0, limit);
}

export async function allItems(limit = 1000) {
  const index = await readIndex();
  const out = [];
  for (const s of index.sections) {
    const items = await readSection(s.slug);
    out.push(...items);
    if (out.length >= limit) break;
  }
  return out.slice(0, limit);
}
