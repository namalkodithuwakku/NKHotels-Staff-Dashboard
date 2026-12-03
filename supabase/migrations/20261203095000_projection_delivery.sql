-- Projection delivery primitives; service role only. Snapshot and acknowledgement
-- are separate transactions. A worker must serialize external writes per property.
create or replace function public.nkh_projection_snapshot(p_property_id uuid)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_revision bigint; v_projected bigint; v_rooms jsonb; v_bookings jsonb;
begin
 perform 1 from public.nkh_properties where id=p_property_id and calendar_source_mode='supabase' for update;
 if not found then raise exception 'Not a native calendar'; end if;
 select q.revision,q.projected_revision into v_revision,v_projected from public.nkh_calendar_projection_queue q join public.nkh_calendar_projection_config c on c.property_id=q.property_id and c.enabled where q.property_id=p_property_id for update of q;
 if not found or v_revision<=v_projected then return null; end if;
 select coalesce(jsonb_agg(to_jsonb(r) order by r.sort_order,r.id),'[]') into v_rooms from public.nkh_calendar_rooms r where r.property_id=p_property_id;
 select coalesce(jsonb_agg(to_jsonb(b) order by b.check_in,b.id),'[]') into v_bookings from public.nkh_calendar_bookings b where b.property_id=p_property_id and lower(b.booking_status)<>'cancelled';
 return jsonb_build_object('propertyId',p_property_id,'revision',v_revision::text,'rooms',v_rooms,'bookings',v_bookings);
end; $$;
create or replace function public.nkh_projection_ack(p_property_id uuid,p_revision bigint)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 update public.nkh_calendar_projection_queue set projected_revision=p_revision,last_error=null where property_id=p_property_id and revision>=p_revision and projected_revision<p_revision;
 return found;
end; $$;
revoke all on function public.nkh_projection_snapshot(uuid),public.nkh_projection_ack(uuid,bigint) from public,anon,authenticated;
grant execute on function public.nkh_projection_snapshot(uuid),public.nkh_projection_ack(uuid,bigint) to service_role;
