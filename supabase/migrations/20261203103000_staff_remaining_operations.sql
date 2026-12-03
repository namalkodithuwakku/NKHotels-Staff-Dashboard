create or replace function public.nkh_staff_room_status(p_property_id uuid,p_room_id uuid,p_status text,p_actor text)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare r public.nkh_calendar_rooms%rowtype;
begin
 perform 1 from public.nkh_properties where id=p_property_id and calendar_source_mode='supabase' for update;
 if not found then raise exception 'Calendar not native'; end if;
 if p_status is null or p_status not in ('Available','Ready','Occupied','Dirty','Cleaning','Not Available','Maintenance') or coalesce(trim(p_actor),'')='' then raise exception 'Invalid room status'; end if;
 update public.nkh_calendar_rooms set room_status=p_status,updated_at=now() where property_id=p_property_id and id=p_room_id returning * into r;
 if not found then raise exception 'Room not found'; end if;
 insert into public.nkh_calendar_booking_events(property_id,event_type,performed_by,details) values(p_property_id,'Room status',p_actor,jsonb_build_object('room',r.room_name,'status',p_status));
 return to_jsonb(r);
end; $$;
create or replace function public.nkh_staff_delete_booking(p_property_id uuid,p_booking_id uuid,p_actor text)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare b public.nkh_calendar_bookings%rowtype;
begin
 perform 1 from public.nkh_properties where id=p_property_id and calendar_source_mode='supabase' for update;
 if not found or coalesce(trim(p_actor),'')='' then raise exception 'Invalid operation'; end if;
 select * into b from public.nkh_calendar_bookings where property_id=p_property_id and id=p_booking_id for update;
 if not found then raise exception 'Booking not found'; end if;
 insert into public.nkh_calendar_booking_events(property_id,booking_group_key,booking_id,event_type,performed_by) values(p_property_id,b.booking_group_key,b.id,'Permanently deleted',p_actor);
 delete from public.nkh_calendar_bookings where property_id=p_property_id and (id=b.id or booking_group_key=b.booking_group_key);
 return true;
end; $$;
revoke all on function public.nkh_staff_room_status(uuid,uuid,text,text),public.nkh_staff_delete_booking(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.nkh_staff_room_status(uuid,uuid,text,text),public.nkh_staff_delete_booking(uuid,uuid,text) to service_role;
