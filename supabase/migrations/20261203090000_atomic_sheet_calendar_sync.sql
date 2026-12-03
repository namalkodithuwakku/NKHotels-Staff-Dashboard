-- Opt-in atomic replacement of legacy Sheet snapshots. Apply before enabling the API flag.
create or replace function public.nkh_replace_sheet_calendar(p_property_id uuid, p_rooms jsonb, p_bookings jsonb)
returns void language plpgsql security invoker set search_path = public, pg_temp as $$
declare v_mode text;
begin
  select calendar_source_mode into v_mode from public.nkh_properties where id = p_property_id for update;
  if v_mode is distinct from 'google_sheet' then
    raise exception 'Google Sheet sync is off for this property';
  end if;
  if jsonb_typeof(p_rooms) is distinct from 'array' or jsonb_typeof(p_bookings) is distinct from 'array' then
    raise exception 'Invalid calendar snapshot';
  end if;
  if jsonb_array_length(p_rooms) = 0 then raise exception 'Empty room snapshot rejected'; end if;
  delete from public.nkh_calendar_bookings where property_id = p_property_id;
  delete from public.nkh_calendar_rooms where property_id = p_property_id;
  insert into public.nkh_calendar_rooms(property_id,source_key,room_name,room_type,room_status,sort_order,updated_at)
  select p_property_id,x.source_key,x.room_name,x.room_type,x.room_status,x.sort_order,now()
  from jsonb_populate_recordset(null::public.nkh_calendar_rooms,p_rooms) x;
  insert into public.nkh_calendar_bookings(property_id,source_key,booking_group_key,booking_reference,guest_name,room_name,room_type,booking_source,booking_status,check_in,check_out,notes,updated_at)
  select p_property_id,x.source_key,x.booking_group_key,x.booking_reference,x.guest_name,x.room_name,x.room_type,x.booking_source,x.booking_status,x.check_in,x.check_out,x.notes,now()
  from jsonb_populate_recordset(null::public.nkh_calendar_bookings,p_bookings) x;
  insert into public.nkh_calendar_sync_state(property_id,last_started_at,last_completed_at,last_status,last_error,rooms_synced,bookings_synced,updated_at)
  values(p_property_id,now(),now(),'Ready',null,jsonb_array_length(p_rooms),jsonb_array_length(p_bookings),now())
  on conflict(property_id) do update set last_started_at=excluded.last_started_at,last_completed_at=excluded.last_completed_at,last_status='Ready',last_error=null,rooms_synced=excluded.rooms_synced,bookings_synced=excluded.bookings_synced,updated_at=excluded.updated_at;
end;
$$;
revoke all on function public.nkh_replace_sheet_calendar(uuid,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.nkh_replace_sheet_calendar(uuid,jsonb,jsonb) to service_role;
