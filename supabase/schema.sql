-- Run this once in Supabase Dashboard -> SQL Editor to create the account governance table.
-- RLS is enabled with NO public policies so only the backend SUPABASE_SERVICE_ROLE_KEY can read or write.

create table if not exists public.hc_accounts (
  uid text primary key,
  email text not null,
  full_name text not null default '',
  phone text not null default '',
  dob text not null default '',
  age integer,
  gender text not null default 'unspecified',
  blood_group text not null default '',
  auth_provider text not null default 'password',
  verified boolean not null default false,
  verified_method text not null default '',
  status text not null default 'active' check (status in ('active', 'pending_deletion', 'suspended', 'purged')),
  deletion_requested_at timestamptz,
  scheduled_purge_at timestamptz,
  deletion_reason text not null default '',
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_hc_accounts_status_purge
  on public.hc_accounts (status, scheduled_purge_at);

create index if not exists idx_hc_accounts_email
  on public.hc_accounts (email);

alter table public.hc_accounts
  add column if not exists blood_group text not null default '';

alter table public.hc_accounts enable row level security;

create table if not exists public.hc_admins (
  email text primary key,
  added_by text not null default '',
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.hc_admins enable row level security;
