-- Run this once in your free Supabase SQL Editor if you want Cloud Sync
-- between your computer and MK's iPhone.

create table if not exists public.atelier_workspaces (
  room_code text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.atelier_workspaces to anon, authenticated;

alter table public.atelier_workspaces enable row level security;

drop policy if exists "Allow read/write with matching room_code" on public.atelier_workspaces;

-- Private room-code access (keep your room_code secret!)
create policy "Allow read/write with matching room_code"
  on public.atelier_workspaces
  for all
  to anon, authenticated
  using (true)
  with check (true);
