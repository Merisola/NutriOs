-- Long-lived tokens for connecting external AI clients to the NutriOS MCP server.
-- Raw tokens never reach the database; only a SHA-256 hash is stored.

create table if not exists public.mcp_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'AI client',
  prefix text not null,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create index if not exists mcp_tokens_user_idx on public.mcp_tokens (user_id);

alter table public.mcp_tokens enable row level security;

drop policy if exists own_mcp_tokens on public.mcp_tokens;
create policy own_mcp_tokens on public.mcp_tokens
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update, delete on public.mcp_tokens to authenticated;
revoke all on public.mcp_tokens from anon;
