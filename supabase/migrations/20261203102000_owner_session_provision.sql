-- Provision sessions only for previously approved accounts and property grants.
create or replace function public.nkh_provision_owner_session(p_token_hash text,p_username text,p_role text,p_property_id uuid)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_account uuid;
begin
 if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then return false; end if;
 select a.id into v_account from public.nkh_owner_accounts a
 join public.nkh_owner_property_access x on x.account_id=a.id
 join public.nkh_properties p on p.id=x.property_id
 where lower(a.username)=lower(p_username) and a.role=p_role and a.enabled
 and x.property_id=p_property_id and p.calendar_source_mode='supabase' and p.client_status in ('Active','Onboarding')
 for update of a;
 if not found then return false; end if;
 insert into public.nkh_owner_sessions(token_hash,account_id,expires_at)
 values(p_token_hash,v_account,now()+interval '15 minutes')
 on conflict(token_hash) do update set expires_at=excluded.expires_at
 where nkh_owner_sessions.account_id=v_account and nkh_owner_sessions.revoked_at is null;
 return found;
end; $$;
revoke all on function public.nkh_provision_owner_session(text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.nkh_provision_owner_session(text,text,text,uuid) to service_role;
