create or replace function public.health_oauth_records(token_digest text, operation text, args jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  credential duo_private.health_oauth_sessions;
  body jsonb;
begin
  select * into credential from duo_private.health_oauth_sessions
    where access_digest=token_digest and access_expires_at>now() and refresh_expires_at>now()
    for share;
  if not found then raise insufficient_privilege; end if;

  if operation='profiles' then
    select coalesce(jsonb_agg(item - 'birth_date'),'[]'::jsonb) into body
      from jsonb_array_elements(public.health_dispatch(credential.owner_id,'profiles','{}'::jsonb)) as profiles(item)
      where item->>'id'=credential.owner_id::text;
    return body;
  end if;
  if operation not in ('history','all','record','batch','update','delete','restore','append','finish') or
       (args->>'profile_id')::uuid is distinct from credential.owner_id or
       coalesce((args->>'deleted')::boolean,false)
    then raise insufficient_privilege; end if;

  if operation='record' then
    body:=public.health_dispatch(credential.owner_id,operation,args);
    if body->>'deleted_at' is not null then raise insufficient_privilege; end if;
    return body;
  elsif operation in ('update','delete','restore','append','finish') then
    if not credential.can_write or not credential.can_edit or
      (operation in ('delete','restore') and args->'confirm' is distinct from 'true'::jsonb) or
      (operation='update' and (args->'record'->>'profile_id')::uuid is distinct from credential.owner_id)
      then raise insufficient_privilege; end if;
  elsif operation='batch' then
    if not credential.can_write or coalesce((args->>'restore')::boolean,false) or (
      select exists (select 1 from jsonb_array_elements(args->'records') r(record)
        where record->>'source' is distinct from 'chatgpt' or (record->>'profile_id')::uuid is distinct from credential.owner_id)
      ) then raise insufficient_privilege; end if;
  end if;

  return public.health_dispatch(credential.owner_id,operation,args);
end;
$$;

revoke all on function public.health_oauth_records(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.health_oauth_records(text,text,jsonb) to service_role;
