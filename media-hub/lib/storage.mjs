// Storage adapter.
//
// Two drivers, chosen automatically:
//   json     -> data/index.json + data/items/<section>.json   (local dev, GitHub Actions, zip)
//   supabase -> mh_sections / mh_items / mh_crawl_runs tables (set SUPABASE_URL + SERVICE_ROLE_KEY)
//
// Both drivers implement the same small interface so the crawler and the API never
// care where the data lives.

import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const DATA_DIR = process.env.MEDIA_DATA_DIR || path.join(process.cwd(), 'data');

export function driverName() {
  return process.env.SUPABASE_URL && (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY)
    ? 'supabase'
    : 'json';
}

function pickNumber(...candidates) {
  for (const c of candidates) {
    if (typeof c === 'number' && Number.isFinite(c)) return c;
  }
  return null;
}

export function normalizeItem(item, existing) {
  const id = item.id;
  const now = new Date().toISOString();
  const ep = item.episode && typeof item.episode === 'object' ? item.episode : null;
  const season = ep ? pickNumber(ep.season) : pickNumber(item.season, existing?.season);
  const episode = ep ? pickNumber(ep.episode) : pickNumber(item.episode, existing?.episode);
  return {
    id,
    section: item.section,
    source: item.source || existing?.source || 'html',
    collection: item.collection || existing?.collection || null,
    section_name: item.section_name || existing?.section_name || null,
    year: item.year ?? existing?.year ?? null,
    url: item.url,
    slug: item.slug || '',
    title: item.title || '',
    poster: item.poster || existing?.poster || '',
    description: item.description || existing?.description || '',
    quality: unique([...(item.quality || []), ...(existing?.quality || [])]),
    languages: unique([...(item.languages || []), ...(existing?.languages || [])]),
    season: season ?? existing?.season ?? null,
    episode: episode ?? existing?.episode ?? null,
    size_raw: item.size?.raw || existing?.size_raw || null,
    size_bytes: item.size?.bytes || existing?.size_bytes || null,
    links: mergeLinks(existing?.links || [], item.links || []),
    summary: item.summary || existing?.summary || null,
    has_media: Boolean(item.has_media ?? existing?.has_media),
    hash: item.hash || existing?.hash || '',
    first_seen: existing?.first_seen || now,
    last_seen: now,
    updated_at: now,
  };
}

function unique(arr) {
  return [...new Set(arr.filter(Boolean))];
}

export function mergeLinks(oldLinks, newLinks) {
  const map = new Map();
  for (const l of [...oldLinks, ...newLinks]) {
    const key = `${l.kind}|${l.url}`;
    if (!map.has(key)) map.set(key, l);
  }
  return [...map.values()];
}

// ------------------------------------------------------------------ JSON driver
class JsonStore {
  driver = 'json';

  constructor(dir = DATA_DIR) {
    this.dir = dir;
    this.itemsDir = path.join(dir, 'items');
    this.cache = new Map();
    this.index = null;
    this.dirtySections = new Set();
  }

  async init() {
    await fs.mkdir(this.itemsDir, { recursive: true });
    try {
      this.index = JSON.parse(await fs.readFile(path.join(this.dir, 'index.json'), 'utf8'));
    } catch {
      this.index = { generated_at: null, sections: [], runs: [] };
    }
    return this;
  }

  async getSectionItems(slug) {
    if (this.cache.has(slug)) return this.cache.get(slug);
    let items = [];
    try {
      const file = JSON.parse(await fs.readFile(path.join(this.itemsDir, `${slug}.json`), 'utf8'));
      items = file.items || [];
    } catch {
      items = [];
    }
    this.cache.set(slug, items);
    return items;
  }

  async putItems(items) {
    const byId = new Map(items.map((i) => [i.id, i]));
    const touched = new Set();
    for (const item of items) {
      const list = await this.getSectionItems(item.section);
      const idx = list.findIndex((x) => x.id === item.id);
      if (idx === -1) list.push(item);
      else list[idx] = item;
      touched.add(item.section);
    }
    for (const slug of touched) this.dirtySections.add(slug);
    return byId.size;
  }

  async countSectionItems(slug) {
    return (await this.getSectionItems(slug)).length;
  }

  async statsSection(slug) {
    const items = await this.getSectionItems(slug);
    return { total: items.length, with_links: items.filter((i) => i.has_media).length };
  }

  async sectionUrlAge(slug) {
    const items = await this.getSectionItems(slug);
    return new Map(items.map((i) => [i.url, i.last_seen]));
  }

  async flush() {
    for (const slug of this.dirtySections) {
      const items = this.cache.get(slug) || [];
      items.sort((a, b) => String(b.last_seen).localeCompare(String(a.last_seen)));
      await fs.writeFile(
        path.join(this.itemsDir, `${slug}.json`),
        JSON.stringify({ section: slug, count: items.length, items }, null, 0),
      );
    }
    this.dirtySections.clear();
  }

  async getIndex() {
    return this.index;
  }

  async saveIndex(index) {
    this.index = index;
    await this.flush();
    await fs.writeFile(path.join(this.dir, 'index.json'), JSON.stringify(index, null, 2));
  }

  async recordRun(run) {
    this.index.runs = [run, ...(this.index.runs || [])].slice(0, 50);
    await this.saveIndex(this.index);
  }
}

// -------------------------------------------------------------- Supabase driver
class SupabaseStore {
  driver = 'supabase';

  constructor() {
    this.client = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY,
      { auth: { persistSession: false } },
    );
    this.sectionCache = new Map();
    this.index = null;
  }

  async init() {
    const { data, error } = await this.client.from('mh_sections').select('*');
    if (error) throw new Error(`mh_sections: ${error.message} — run supabase/schema.sql first`);
    this.index = {
      generated_at: new Date().toISOString(),
      sections: (data || []).map(rowToSection),
      runs: [],
    };
    return this;
  }

  async getSectionItems(slug) {
    const { data, error } = await this.client
      .from('mh_items')
      .select('*')
      .eq('section', slug)
      .order('last_seen', { ascending: false })
      .limit(10000);
    if (error) throw new Error(error.message);
    return (data || []).map(rowToItem);
  }

  async putItems(items) {
    if (!items.length) return 0;
    // items reference mh_sections(slug), so the section row must exist first
    const sectionRows = new Map();
    for (const i of items) {
      if (!i.section || sectionRows.has(i.section)) continue;
      sectionRows.set(i.section, {
        slug: i.section,
        name: i.section_name || i.section,
        source: i.source || null,
        url: i.collection
          ? `https://archive.org/details/${i.collection}`
          : i.section_url || null,
      });
    }
    if (sectionRows.size) {
      const { error } = await this.client
        .from('mh_sections')
        .upsert([...sectionRows.values()], { onConflict: 'slug' });
      if (error) throw new Error(`mh_sections upsert: ${error.message}`);
    }
    // the same item can show up twice in one run (overlapping pages), and
    // Postgres rejects a duplicate id inside a single upsert batch
    const deduped = new Map(items.map((item) => [item.id, item]));
    const rows = [...deduped.values()].map(itemToRow);
    for (let i = 0; i < rows.length; i += 100) {
      const chunk = rows.slice(i, i + 100);
      const { error } = await this.client.from('mh_items').upsert(chunk, { onConflict: 'id' });
      if (error) throw new Error(`mh_items upsert: ${error.message}`);
    }
    return rows.length;
  }

  async flush() {}

  async countSectionItems(slug) {
    const { count, error } = await this.client
      .from('mh_items')
      .select('id', { count: 'exact', head: true })
      .eq('section', slug);
    if (error) return null;
    return count ?? null;
  }

  /** url → last_seen for a whole section, paged (PostgREST caps one response). */
  async sectionUrlAge(slug) {
    const ages = new Map();
    for (let from = 0; from < 100000; from += 1000) {
      const { data, error } = await this.client
        .from('mh_items')
        .select('url,last_seen')
        .eq('section', slug)
        .order('id')
        .range(from, from + 999);
      if (error) break;
      for (const row of data || []) ages.set(row.url, row.last_seen);
      if (!data || data.length < 1000) break;
    }
    return ages;
  }

  /** Item count straight from the DB, so a crawl never works from a truncated list. */
  async statsSection(slug) {
    const total = await this.countSectionItems(slug);
    const { count: withLinks } = await this.client
      .from('mh_items')
      .select('id', { count: 'exact', head: true })
      .eq('section', slug)
      .eq('has_media', true);
    return { total: total ?? 0, with_links: withLinks ?? 0 };
  }

  async getIndex() {
    return this.index;
  }

  async saveIndex(index) {
    this.index = index;
    const rows = index.sections
      .filter((s) => (s.item_count ?? 0) > 0)
      .map((s) => ({
        slug: s.slug,
        name: s.name,
        source: s.source || null,
        url: s.url,
        item_count: s.item_count ?? 0,
        with_links: s.with_links ?? 0,
        last_crawled: s.last_crawled ?? null,
        updated_at: new Date().toISOString(),
      }));
    if (rows.length) {
      const { error } = await this.client.from('mh_sections').upsert(rows, { onConflict: 'slug' });
      if (error) throw new Error(`mh_sections upsert: ${error.message}`);
    }
  }

  async recordRun(run) {
    await this.client.from('mh_crawl_runs').insert(run);
  }

  async getRuns() {
    const { data } = await this.client
      .from('mh_crawl_runs')
      .select('*')
      .order('started_at', { ascending: false })
      .limit(20);
    return data || [];
  }
}

export function itemToRow(i) {
  return {
    id: i.id,
    section: i.section,
    source: i.source || 'html',
    collection: i.collection || null,
    section_name: i.section_name || null,
    year: i.year ?? null,
    url: i.url,
    slug: i.slug,
    title: i.title,
    poster: i.poster,
    description: i.description,
    quality: i.quality,
    languages: i.languages,
    season: i.season,
    episode: i.episode,
    size_raw: i.size_raw,
    size_bytes: i.size_bytes,
    links: i.links,
    summary: i.summary,
    has_media: i.has_media,
    hash: i.hash,
    first_seen: i.first_seen,
    last_seen: i.last_seen,
    updated_at: i.updated_at,
  };
}

export function rowToItem(r) {
  return {
    id: r.id,
    section: r.section,
    source: r.source || 'html',
    collection: r.collection || null,
    section_name: r.section_name || null,
    year: r.year ?? null,
    url: r.url,
    slug: r.slug,
    title: r.title,
    poster: r.poster || '',
    description: r.description || '',
    quality: r.quality || [],
    languages: r.languages || [],
    season: r.season,
    episode: r.episode,
    size_raw: r.size_raw,
    size_bytes: r.size_bytes,
    links: r.links || [],
    summary: r.summary,
    has_media: r.has_media,
    hash: r.hash,
    first_seen: r.first_seen,
    last_seen: r.last_seen,
    updated_at: r.updated_at,
  };
}

function rowToSection(r) {
  return {
    slug: r.slug,
    name: r.name,
    source: r.source || null,
    url: r.url,
    item_count: r.item_count || 0,
    with_links: r.with_links || 0,
    last_crawled: r.last_crawled,
  };
}

export async function openStore() {
  const store = driverName() === 'supabase' ? new SupabaseStore() : new JsonStore();
  await store.init();
  return store;
}

export { JsonStore, SupabaseStore };
