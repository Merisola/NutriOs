-- Per-user MCP connection key (raw secret stored; used in ?key= URL).
-- Auto-generated on first settings open; user can regenerate to invalidate the old URL.

create table if not exists public.mcp_keys (
  user_id uuid primary key references auth.users(id) on delete cascade,
  secret text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

alter table public.mcp_keys enable row level security;

drop policy if exists own_mcp_keys on public.mcp_keys;
create policy own_mcp_keys on public.mcp_keys
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update on public.mcp_keys to authenticated;
revoke all on public.mcp_keys from anon;