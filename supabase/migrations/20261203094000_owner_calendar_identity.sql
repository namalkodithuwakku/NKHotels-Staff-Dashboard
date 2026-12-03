-- Owner portal identity foundation. No accounts or sessions are imported by this migration.
create table if not exists public.nkh_owner_accounts (
 id uuid primary key default gen_random_uuid(),
 legacy_client_id text not null unique,
 username text not null,
 role text not null check(role in ('CLIENT','TEAM','MASTER')),
 enabled boolean not null default false,
 updated_at timestamptz not null default now()
);
create unique index if not exists nkh_owner_username_ci on public.nkh_owner_accounts(lower(username));
create table if not exists public.nkh_owner_property_access (
 account_id uuid not null references public.nkh_owner_accounts(id) on delete cascade,
 property_id uuid not null references public.nkh_properties(id) on delete cascade,
 primary key(account_id,property_id)
);
create table if not exists public.nkh_owner_sessions (
 token_hash text primary key check(token_hash ~ '^[0-9a-f]{64}$'),
 account_id uuid not null references public.nkh_owner_accounts(id) on delete cascade,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 revoked_at timestamptz,
 check(expires_at>created_at)
);
create index if not exists nkh_owner_sessions_account_idx on public.nkh_owner_sessions(account_id);
alter table public.nkh_owner_accounts enable row level security;
alter table public.nkh_owner_property_access enable row level security;
alter table public.nkh_owner_sessions enable row level security;
revoke all on public.nkh_owner_accounts,public.nkh_owner_property_access,public.nkh_owner_sessions from public,anon,authenticated;
grant select,insert,update,delete on public.nkh_owner_accounts,public.nkh_owner_property_access,public.nkh_owner_sessions to service_role;
create or replace function public.nkh_authorize_owner_calendar(p_token_hash text,p_property_id uuid)
returns table(account_id uuid,username text,role text)
language sql stable security invoker set search_path=public,pg_temp as $$
 select a.id,a.username,a.role
 from public.nkh_owner_sessions s
 join public.nkh_owner_accounts a on a.id=s.account_id
 join public.nkh_owner_property_access x on x.account_id=a.id and x.property_id=p_property_id
 join public.nkh_properties p on p.id=x.property_id
 where s.token_hash=p_token_hash and s.revoked_at is null and s.expires_at>now()
 and a.enabled and p.calendar_source_mode='supabase' and p.client_status in ('Active','Onboarding');
$$;
revoke all on function public.nkh_authorize_owner_calendar(text,uuid) from public,anon,authenticated;
grant execute on function public.nkh_authorize_owner_calendar(text,uuid) to service_role;
