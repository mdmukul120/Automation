-- Expose Hub — database schema
-- Run this once in the Supabase SQL editor (or with a migration).
-- Every table is prefixed with `expose_` so it can live next to other projects.

create extension if not exists pgcrypto;

-- ── categories ───────────────────────────────────────────────────────────────
create table if not exists expose_categories (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null,
  emoji       text,
  accent      text,
  sort_order  int  not null default 0,
  created_at  timestamptz not null default now()
);

-- ── videos / content items ───────────────────────────────────────────────────
create table if not exists expose_videos (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique,
  title          text not null,
  description    text,
  thumbnail_url  text,
  video_url      text,
  embed_url      text,
  category_id    uuid references expose_categories(id) on delete set null,
  tags           text[] default '{}',
  duration       text,
  is_active      boolean not null default true,
  sort_order     int not null default 0,
  view_count     int not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists expose_videos_category_idx on expose_videos (category_id);
create index if not exists expose_videos_active_idx   on expose_videos (is_active, sort_order, created_at desc);

-- ── tutorials ────────────────────────────────────────────────────────────────
create table if not exists expose_tutorials (
  id             uuid primary key default gen_random_uuid(),
  title          text not null,
  description    text,
  thumbnail_url  text,
  embed_content  text,
  link_url       text,
  sort_order     int not null default 0,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ── shortcut links ───────────────────────────────────────────────────────────
create table if not exists expose_links (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  description  text,
  icon         text,
  url          text not null,
  sort_order   int not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now()
);

-- ── view counter (called by /api/views) ──────────────────────────────────────
create or replace function expose_increment_view(video_id uuid)
returns void
language sql
security definer
as $$
  update expose_videos
     set view_count = view_count + 1
   where id = video_id;
$$;

-- ── security ─────────────────────────────────────────────────────────────────
-- The site only talks to Postgres from the server (service_role key), so RLS with
-- no policies keeps anon/authenticated clients completely out.
alter table expose_categories enable row level security;
alter table expose_videos     enable row level security;
alter table expose_tutorials  enable row level security;
alter table expose_links      enable row level security;

-- ── seed: a few lawful starter categories ────────────────────────────────────
insert into expose_categories (slug, name, emoji, sort_order) values
  ('movies',    'Movies',    '🎬', 0),
  ('music',     'Music',     '🎵', 1),
  ('sports',    'Sports',    '⚽', 2),
  ('learning',  'Learning',  '🎓', 3),
  ('tech',      'Tech',      '💻', 4)
on conflict (slug) do nothing;
