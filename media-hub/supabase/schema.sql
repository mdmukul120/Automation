-- MediaHub storage schema (Supabase / Postgres 15+)
-- Run this in the SQL editor of your project (or via `supabase db push`).

create table if not exists mh_sections (
  slug          text primary key,
  name          text not null,
  source        text,
  url           text,
  item_count    integer not null default 0,
  with_links    integer not null default 0,
  last_crawled  timestamptz,
  updated_at    timestamptz not null default now()
);

create table if not exists mh_items (
  id           text primary key,
  section      text not null references mh_sections(slug) on delete cascade,
  source       text,
  collection   text,
  section_name text,
  year         integer,
  url          text not null,
  slug         text,
  title        text not null,
  poster       text,
  description  text,
  quality      jsonb not null default '[]'::jsonb,
  languages    jsonb not null default '[]'::jsonb,
  season       integer,
  episode      integer,
  size_raw     text,
  size_bytes   bigint,
  links        jsonb not null default '[]'::jsonb,
  summary      jsonb,
  has_media    boolean not null default false,
  hash         text,
  first_seen   timestamptz not null default now(),
  last_seen    timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists mh_items_section_idx on mh_items (section);
create index if not exists mh_items_last_seen_idx on mh_items (last_seen desc);
create index if not exists mh_items_has_media_idx on mh_items (section, has_media);
create index if not exists mh_items_title_trgm on mh_items using gin (to_tsvector('simple', title));

create table if not exists mh_crawl_runs (
  id              bigserial primary key,
  started_at      timestamptz,
  finished_at     timestamptz,
  trigger         text,
  base_url        text,
  sections_total  integer,
  sections_ok     integer,
  pages           integer,
  items_seen      integer,
  items_new       integer,
  items_updated   integer,
  items_unchanged integer,
  errors          jsonb,
  details         jsonb,
  created_at      timestamptz not null default now()
);

-- PostgREST access: the app talks with the service role key on the server only.
alter table mh_sections  enable row level security;
alter table mh_items     enable row level security;
alter table mh_crawl_runs enable row level security;

-- Public read-only access (optional; remove if the API should stay private).
drop policy if exists mh_sections_read on mh_sections;
create policy mh_sections_read on mh_sections for select using (true);

drop policy if exists mh_items_read on mh_items;
create policy mh_items_read on mh_items for select using (true);

drop policy if exists mh_runs_read on mh_crawl_runs;
create policy mh_runs_read on mh_crawl_runs for select using (true);
