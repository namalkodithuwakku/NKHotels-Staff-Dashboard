-- Staged infrastructure only. No property is activated by this migration.
create table if not exists public.nkh_calendar_projection_config (
 property_id uuid primary key references public.nkh_properties(id) on delete cascade,
 enabled boolean not null default false
);
create table if not exists public.nkh_calendar_projection_queue (
 property_id uuid primary key references public.nkh_properties(id) on delete cascade,
 revision bigint not null default 1,
 projected_revision bigint not null default 0,
 updated_at timestamptz not null default now(),
 last_error text,
 check (projected_revision <= revision)
);
alter table public.nkh_calendar_projection_config enable row level security;
alter table public.nkh_calendar_projection_queue enable row level security;
revoke all on public.nkh_calendar_projection_config, public.nkh_calendar_projection_queue from anon, authenticated;
grant select,insert,update,delete on public.nkh_calendar_projection_config, public.nkh_calendar_projection_queue to service_role;

-- Serialize native booking writes by property, including legacy Staff API writes.
-- This avoids imposing an exclusion constraint on potentially inconsistent legacy snapshots.
create or replace function public.nkh_guard_native_booking()
returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_mode text;
begin
 if tg_op='UPDATE' and new.property_id is distinct from old.property_id then
   raise exception 'Booking property cannot change';
 end if;
 select calendar_source_mode into v_mode from public.nkh_properties where id=new.property_id for update;
 if v_mode='supabase' and lower(new.booking_status) <> 'cancelled' then
   if exists(select 1 from public.nkh_calendar_bookings b
     where b.property_id=new.property_id and b.room_name=new.room_name
     and b.id<>new.id and lower(b.booking_status)<>'cancelled'
     and b.check_in<new.check_out and b.check_out>new.check_in) then
     raise exception 'Room already booked' using errcode='23P01';
   end if;
 end if;
 return new;
end;
$$;
-- Install the guard only after existing native bookings have been audited.
-- Explicit activation SQL is documented separately.

create or replace function public.nkh_queue_calendar_projection()
returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
declare p uuid;
begin
 if tg_op='DELETE' then p:=old.property_id; else p:=new.property_id; end if;
 if exists(select 1 from public.nkh_calendar_projection_config c join public.nkh_properties h on h.id=c.property_id
   where c.property_id=p and c.enabled and h.calendar_source_mode='supabase') then
   insert into public.nkh_calendar_projection_queue(property_id) values(p)
   on conflict(property_id) do update set revision=nkh_calendar_projection_queue.revision+1,updated_at=now();
 end if;
 return null;
end;
$$;
drop trigger if exists nkh_queue_booking_projection on public.nkh_calendar_bookings;
create trigger nkh_queue_booking_projection after insert or update or delete on public.nkh_calendar_bookings
for each row execute function public.nkh_queue_calendar_projection();
drop trigger if exists nkh_queue_room_projection on public.nkh_calendar_rooms;
create trigger nkh_queue_room_projection after insert or update or delete on public.nkh_calendar_rooms
for each row execute function public.nkh_queue_calendar_projection();
