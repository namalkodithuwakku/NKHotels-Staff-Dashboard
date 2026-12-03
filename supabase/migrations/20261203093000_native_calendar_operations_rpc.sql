-- Staged service-only operations. Existing routes remain unchanged.
create or replace function public.nkh_native_calendar_operation(
 p_property_id uuid,p_action text,p_booking_id uuid,p_room text,p_status text,p_actor text,p_reason text
) returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_mode text; b public.nkh_calendar_bookings%rowtype; r public.nkh_calendar_rooms%rowtype; n integer;
begin
 select calendar_source_mode into v_mode from public.nkh_properties where id=p_property_id for update;
 if v_mode is distinct from 'supabase' then raise exception 'Calendar is not native'; end if;
 if coalesce(trim(p_actor),'')='' then raise exception 'Actor required'; end if;
 if p_action='room_status' then
   if p_status is null or p_status not in ('READY','OCCUPIED','DIRTY','CLEANING','NOT_AVAILABLE') then raise exception 'Invalid room status'; end if;
   update public.nkh_calendar_rooms set room_status=p_status,updated_at=now() where property_id=p_property_id and room_name=p_room;
   get diagnostics n=row_count;
   if n<>1 then raise exception 'Room missing or ambiguous'; end if;
   insert into public.nkh_calendar_booking_events(property_id,event_type,performed_by,details) values(p_property_id,'Room status',p_actor,jsonb_build_object('room',p_room,'status',p_status));
   return jsonb_build_object('success',true,'room',p_room,'status',p_status,'updatedBy',p_actor);
 end if;
 select * into b from public.nkh_calendar_bookings where property_id=p_property_id and id=p_booking_id for update;
 if not found or lower(b.booking_status)='cancelled' then raise exception 'Active booking not found'; end if;
 if p_action='cancel' then
   update public.nkh_calendar_bookings set booking_status='Cancelled',cancelled_at=now(),cancelled_by=p_actor,cancellation_reason=coalesce(nullif(trim(p_reason),''),'Cancelled'),updated_by=p_actor,updated_at=now()
   where property_id=p_property_id and (id=b.id or booking_group_key=b.booking_group_key) and lower(booking_status)<>'cancelled';
   get diagnostics n=row_count;
   insert into public.nkh_calendar_booking_events(property_id,booking_group_key,booking_id,event_type,performed_by,details) values(p_property_id,b.booking_group_key,b.id,'Cancelled',p_actor,jsonb_build_object('allocations',n,'reason',p_reason));
   return jsonb_build_object('success',true,'allocations',n);
 elsif p_action='move' then
   if p_room=b.room_name then raise exception 'Choose a different room'; end if;
   select * into strict r from public.nkh_calendar_rooms where property_id=p_property_id and room_name=p_room;
   if upper(replace(r.room_status,' ','_'))='NOT_AVAILABLE' then raise exception 'Target room unavailable'; end if;
   if exists(select 1 from public.nkh_calendar_bookings x where x.property_id=p_property_id and x.room_name=p_room and x.id<>b.id and lower(x.booking_status)<>'cancelled' and x.check_in<b.check_out and x.check_out>b.check_in) then raise exception 'Room already booked' using errcode='23P01'; end if;
   update public.nkh_calendar_bookings set room_name=r.room_name,room_type=r.room_type,updated_by=p_actor,updated_at=now() where id=b.id returning * into b;
   insert into public.nkh_calendar_booking_events(property_id,booking_group_key,booking_id,event_type,performed_by,details) values(p_property_id,b.booking_group_key,b.id,'Room moved',p_actor,jsonb_build_object('to',p_room));
   return to_jsonb(b);
 end if;
 raise exception 'Unsupported calendar operation';
end; $$;
revoke all on function public.nkh_native_calendar_operation(uuid,text,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.nkh_native_calendar_operation(uuid,text,uuid,text,text,text,text) to service_role;
