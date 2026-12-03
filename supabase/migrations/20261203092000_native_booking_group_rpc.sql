-- Service-only atomic group replacement; not wired to production routes yet.
create or replace function public.nkh_replace_native_booking_group(
 p_property_id uuid, p_group_key text, p_rows jsonb, p_actor text, p_expected jsonb
) returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_mode text; v_before jsonb; v_after jsonb;
begin
 select calendar_source_mode into v_mode from public.nkh_properties where id=p_property_id for update;
 if v_mode is distinct from 'supabase' then raise exception 'Calendar is not native'; end if;
 if coalesce(trim(p_group_key),'')='' or coalesce(trim(p_actor),'')='' or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)=0 then raise exception 'Invalid booking group'; end if;
 select coalesce(jsonb_agg(to_jsonb(b) order by b.id),'[]'::jsonb) into v_before
 from public.nkh_calendar_bookings b where b.property_id=p_property_id and b.booking_group_key=p_group_key;
 if v_before is distinct from p_expected then raise exception 'Booking changed; refresh first' using errcode='40001'; end if;
 if exists(select 1 from jsonb_populate_recordset(null::public.nkh_calendar_bookings,p_rows) x
 where x.id is null or coalesce(trim(x.guest_name),'')='' or x.check_in is null or x.check_out is null or x.check_out<=x.check_in
 or coalesce(trim(x.source_key),'')='' or x.booking_status is null or lower(x.booking_status)='cancelled'
 or (select count(*) from public.nkh_calendar_rooms r where r.property_id=p_property_id and r.room_name=x.room_name)<>1) then raise exception 'Invalid room allocation'; end if;
 if exists(select 1 from jsonb_populate_recordset(null::public.nkh_calendar_bookings,p_rows) x
 join public.nkh_calendar_bookings b on b.property_id=p_property_id and b.room_name=x.room_name
 and b.booking_group_key is distinct from p_group_key and lower(b.booking_status)<>'cancelled'
 and b.check_in<x.check_out and b.check_out>x.check_in) then raise exception 'Room already booked' using errcode='23P01'; end if;
 if exists(select 1 from jsonb_populate_recordset(null::public.nkh_calendar_bookings,p_rows) x
 join jsonb_populate_recordset(null::public.nkh_calendar_bookings,p_rows) y on x.id<>y.id and x.room_name=y.room_name
 and x.check_in<y.check_out and x.check_out>y.check_in) then raise exception 'Overlapping allocations' using errcode='23P01'; end if;
 delete from public.nkh_calendar_bookings where property_id=p_property_id and booking_group_key=p_group_key;
 with inserted as (
 insert into public.nkh_calendar_bookings(id,property_id,source_key,booking_group_key,booking_reference,guest_name,room_name,room_type,booking_source,booking_status,check_in,check_out,notes,phone,email,adults,children,children_ages,meal_plan,total_amount,received_amount,payment_status,voucher_sent,currency_code,created_by,created_at,updated_by,updated_at)
 select x.id,p_property_id,x.source_key,p_group_key,x.booking_reference,x.guest_name,x.room_name,r.room_type,coalesce(x.booking_source,'FIT'),x.booking_status,x.check_in,x.check_out,x.notes,x.phone,x.email,coalesce(x.adults,1),coalesce(x.children,0),coalesce(x.children_ages,'{}'),x.meal_plan,x.total_amount,x.received_amount,coalesce(x.payment_status,'Not paid'),coalesce(x.voucher_sent,false),coalesce(x.currency_code,'LKR'),coalesce(x.created_by,p_actor),coalesce(x.created_at,now()),p_actor,now()
 from jsonb_populate_recordset(null::public.nkh_calendar_bookings,p_rows) x join public.nkh_calendar_rooms r on r.property_id=p_property_id and r.room_name=x.room_name returning *
 ) select jsonb_agg(to_jsonb(inserted) order by id) into v_after from inserted;
 insert into public.nkh_calendar_booking_events(property_id,booking_group_key,event_type,performed_by,details)
 values(p_property_id,p_group_key,case when v_before='[]'::jsonb then 'Created' else 'Updated' end,p_actor,jsonb_build_object('allocation_count',jsonb_array_length(v_after)));
 return v_after;
end; $$;
revoke all on function public.nkh_replace_native_booking_group(uuid,text,jsonb,text,jsonb) from public,anon,authenticated;
grant execute on function public.nkh_replace_native_booking_group(uuid,text,jsonb,text,jsonb) to service_role;
