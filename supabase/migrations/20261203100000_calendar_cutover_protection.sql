-- Guard against legacy source switching once a property is explicitly protected.
create table if not exists public.nkh_calendar_cutover_protection (
 property_id uuid primary key references public.nkh_properties(id) on delete cascade,
 protected_at timestamptz not null default now()
);
alter table public.nkh_calendar_cutover_protection enable row level security;
revoke all on public.nkh_calendar_cutover_protection from public,anon,authenticated;
grant select,insert,delete on public.nkh_calendar_cutover_protection to service_role;
create or replace function public.nkh_protect_calendar_mode() returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if old.calendar_source_mode is distinct from new.calendar_source_mode and exists(select 1 from public.nkh_calendar_cutover_protection where property_id=old.id) then
 raise exception 'Protected calendar source cannot be changed';
 end if;
 return new;
end; $$;
drop trigger if exists nkh_protect_calendar_mode on public.nkh_properties;
create trigger nkh_protect_calendar_mode before update of calendar_source_mode on public.nkh_properties for each row execute function public.nkh_protect_calendar_mode();
