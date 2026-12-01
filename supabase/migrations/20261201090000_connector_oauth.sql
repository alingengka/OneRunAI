-- OneRun's own sign-in for the Claude connector (OAuth 2.1 with PKCE and
-- dynamic client registration). Supabase's OAuth server (beta) refuses the
-- requests Claude makes (public client, `resource`, `offline_access`), so the
-- site issues its own tokens for OneRun accounts. Only the server (service
-- role) reads or writes these tables; tokens and codes are stored as SHA-256.

create table if not exists public.oauth_clients (
  id text primary key,
  name text not null,
  redirect_uris text[] not null,
  created_at timestamptz not null default now()
);

create table if not exists public.oauth_codes (
  code_hash text primary key,
  client_id text not null references public.oauth_clients (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  redirect_uri text not null,
  code_challenge text not null,
  scope text not null default '',
  resource text,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.oauth_grants (
  id uuid primary key default gen_random_uuid(),
  client_id text not null references public.oauth_clients (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  scope text not null default '',
  access_hash text not null unique,
  access_expires_at timestamptz not null,
  refresh_hash text not null unique,
  refresh_expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create index if not exists oauth_grants_user on public.oauth_grants (user_id, created_at desc);

alter table public.oauth_clients enable row level security;
alter table public.oauth_codes enable row level security;
alter table public.oauth_grants enable row level security;
-- no policies: only the service role reaches these tables
