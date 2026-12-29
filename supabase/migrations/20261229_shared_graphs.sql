-- Short share links for WikiCrawl (/g/<id>).
--
-- Free-tier safety:
--   * rows are tiny (the app caps each at 100 KB of compressed graph text);
--   * the trigger below keeps only the newest 4,000 rows, so the table can never
--     grow past roughly 400 MB even in the worst case (free tier = 500 MB);
--   * if this table is missing or the project is paused, the app falls back to
--     long #graph= links automatically.
--
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.

create table if not exists public.shared_graphs (
  id          text primary key check (id ~ '^[A-Za-z0-9_-]{10}$'),
  encoded     text not null check (length(encoded) <= 100000),
  seed        text not null check (length(seed) <= 512),
  node_count  integer not null default 0,
  created_at  timestamptz not null default now()
);

-- Only the server (service role) talks to this table; no public policies.
alter table public.shared_graphs enable row level security;

create index if not exists shared_graphs_created_at_idx on public.shared_graphs (created_at desc);

create or replace function public.trim_shared_graphs() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.shared_graphs
  where id in (
    select id from public.shared_graphs
    order by created_at desc
    offset 4000
  );
  return null;
end;
$$;

drop trigger if exists trim_shared_graphs_after_insert on public.shared_graphs;
create trigger trim_shared_graphs_after_insert
  after insert on public.shared_graphs
  for each statement execute function public.trim_shared_graphs();
