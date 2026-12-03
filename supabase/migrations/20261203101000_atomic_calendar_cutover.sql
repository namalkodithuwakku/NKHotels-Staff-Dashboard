-- Explicit service-only cutover. Requires a reviewed complete export and frozen legacy writers.
create table if not exists public.nkh_calendar_cutover_backups(
 property_id uuid primary key references public.nkh_properties(id),
 created_at timestamptz not null default now(),
 snapshot jsonb not null
);
alter table public.nkh_calendar_cutover_backups enable row level security;
revoke all on public.nkh_calendar_cutover_backups from public,anon,authenticated;
grant select,insert on public.nkh_calendar_cutover_backups to service_role;
create or replace function public.nkh_cutover_calendar(p_property_id uuid,p_rooms jsonb,p_bookings jsonb,p_expected_rooms integer,p_expected_bookings integer)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_mode text;
begin
 select calendar_source_mode into v_mode from public.nkh_properties where id=p_property_id for update;
 if v_mode is distinct from 'google_sheet' then raise exception 'Expected legacy calendar'; end if;
 if jsonb_typeof(p_rooms) is distinct from 'array' or jsonb_typeof(p_bookings) is distinct from 'array' or p_expected_rooms is null or p_expected_bookings is null or p_expected_rooms<1 or jsonb_array_length(p_rooms)<>p_expected_rooms or jsonb_array_length(p_bookings)<>p_expected_bookings then raise exception 'Invalid snapshot counts'; end if;
 if exists(select 1 from jsonb_populate_recordset(null::public.nkh_calendar_rooms,p_rooms) r where r.id is null or r.property_id is distinct from p_property_id or coalesce(trim(r.room_name),'')='' or coalesce(trim(r.source_key),'')='') then raise exception 'Invalid room'; end if;
 if exists(select 1 from jsonb_populate_recordset(null::public.nkh_calendar_rooms,p_rooms) r group by r.room_name having count(*)>1) then raise exception 'Duplicate room name'; end if;
 if exists(select 1 from jsonb_populate_recordset(null::public.nkh_calendar_bookings,p_bookings) b where b.id is null or b.property_id is distinct from p_property_id or coalesce(trim(b.booking_group_key),'')='' or coalesce(trim(b.source_key),'')='' or coalesce(trim(b.guest_name),'')='' or b.check_in is null or b.check_out is null or b.check_in>=b.check_out or not exists(select 1 from jsonb_populate_recordset(null::public.nkh_calendar_rooms,p_rooms) r where r.room_name=b.room_name)) then raise exception 'Invalid booking'; end if;
 if exists(select 1 from jsonb_populate_recordset(null::public.nkh_calendar_bookings,p_bookings) a join jsonb_populate_recordset(null::public.nkh_calendar_bookings,p_bookings) b on a.id<b.id and a.room_name=b.room_name and a.check_in<b.check_out and b.check_in<a.check_out where lower(a.booking_status)<>'cancelled' and lower(b.booking_status)<>'cancelled') then raise exception 'Overlapping bookings require reconciliation'; end if;
 insert into public.nkh_calendar_cutover_backups(property_id,snapshot) values(p_property_id,jsonb_build_object('rooms',(select coalesce(jsonb_agg(to_jsonb(r)),'[]') from public.nkh_calendar_rooms r where r.property_id=p_property_id),'bookings',(select coalesce(jsonb_agg(to_jsonb(b)),'[]') from public.nkh_calendar_bookings b where b.property_id=p_property_id)));
 delete from public.nkh_calendar_bookings where property_id=p_property_id;
 delete from public.nkh_calendar_rooms where property_id=p_property_id;
 insert into public.nkh_calendar_rooms select * from jsonb_populate_recordset(null::public.nkh_calendar_rooms,p_rooms);
 insert into public.nkh_calendar_bookings select * from jsonb_populate_recordset(null::public.nkh_calendar_bookings,p_bookings);
 update public.nkh_properties set calendar_source_mode='supabase' where id=p_property_id;
 insert into public.nkh_calendar_cutover_protection(property_id) values(p_property_id);
 return jsonb_build_object('rooms',p_expected_rooms,'bookings',p_expected_bookings,'mode','supabase');
end; $$;
revoke all on function public.nkh_cutover_calendar(uuid,jsonb,jsonb,integer,integer) from public,anon,authenticated;
grant execute on function public.nkh_cutover_calendar(uuid,jsonb,jsonb,integer,integer) to service_role;
