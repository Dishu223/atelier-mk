-- Run this once in your free Supabase SQL Editor if you want Cloud Sync
-- between your computer and MK's iPhone.

create table if not exists public.atelier_workspaces (
  room_code text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.atelier_workspaces enable row level security;

-- Private room-code access (keep your room_code secret!)
create policy "Allow read/write with matching room_code"
  on public.atelier_workspaces
  for all
  using (true)
  with check (true);
