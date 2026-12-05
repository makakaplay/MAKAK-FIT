create table duo_private.health_oauth_requests (
  id uuid primary key default gen_random_uuid(),
  client_id text not null,
  redirect_uri text not null,
  state text not null,
  challenge text not null,
  can_write boolean not null,
  expires_at timestamptz not null default now() + interval '10 minutes',
  owner_id uuid references auth.users(id) on delete cascade,
  code_digest text unique,
  consumed_at timestamptz
);

create table duo_private.health_oauth_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null,
  can_write boolean not null,
  access_digest text unique not null,
  refresh_digest text unique not null,
  access_expires_at timestamptz not null default now() + interval '15 minutes',
  refresh_expires_at timestamptz not null default now() + interval '30 days',
  created_at timestamptz not null default now()
);

alter table duo_private.health_oauth_requests enable row level security;
alter table duo_private.health_oauth_sessions enable row level security;
revoke all on duo_private.health_oauth_requests, duo_private.health_oauth_sessions from public, anon, authenticated;

create function public.health_oauth(action text, args jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  req duo_private.health_oauth_requests;
  credential duo_private.health_oauth_sessions;
  actor uuid := (args->>'actor')::uuid;
  result jsonb;
begin
  if action = 'begin' then
    delete from duo_private.health_oauth_requests where expires_at <= now();
    insert into duo_private.health_oauth_requests (client_id,redirect_uri,state,challenge,can_write)
      values(args->>'client_id',args->>'redirect_uri',args->>'state',args->>'challenge',(args->>'can_write')::boolean)
      returning * into req;
    return jsonb_build_object('id',req.id);
  elsif action = 'details' then
    select * into req from duo_private.health_oauth_requests
      where id=(args->>'request_id')::uuid and expires_at > now() and consumed_at is null and owner_id is null;
    if not found then return null; end if;
    return jsonb_build_object('can_write',req.can_write);
  elsif action in ('approve','deny') then
    if actor is null then raise insufficient_privilege; end if;
    perform pg_advisory_xact_lock(hashtextextended(actor::text,77455));
    update duo_private.health_oauth_requests
      set owner_id=actor, code_digest=case when action='approve' then args->>'code_digest' end,
        consumed_at=case when action='deny' then now() end, expires_at=least(expires_at,now()+interval '2 minutes')
      where id=(args->>'request_id')::uuid and expires_at > now() and consumed_at is null and owner_id is null
      returning * into req;
    if not found then return null; end if;
    return jsonb_build_object('redirect_uri',req.redirect_uri,'state',req.state);
  elsif action = 'exchange' then
    select owner_id into actor from duo_private.health_oauth_requests
      where code_digest=args->>'code_digest' and expires_at>now() and consumed_at is null and owner_id is not null;
    if not found then return null; end if;
    perform pg_advisory_xact_lock(hashtextextended(actor::text,77455));
    update duo_private.health_oauth_requests set consumed_at=now()
      where code_digest=args->>'code_digest' and expires_at>now() and consumed_at is null and owner_id is not null
        and client_id=args->>'client_id' and challenge=args->>'challenge' and redirect_uri=args->>'redirect_uri'
      returning * into req;
    if not found then return null; end if;
    delete from duo_private.health_oauth_sessions where refresh_expires_at <= now();
    insert into duo_private.health_oauth_sessions (owner_id,client_id,can_write,access_digest,refresh_digest)
      values(req.owner_id,req.client_id,req.can_write,args->>'access_digest',args->>'refresh_digest');
    return jsonb_build_object('can_write',req.can_write);
  elsif action = 'refresh' then
    update duo_private.health_oauth_sessions
      set access_digest=args->>'access_digest',refresh_digest=args->>'refresh_digest',access_expires_at=now()+interval '15 minutes'
      where refresh_digest=args->>'old_digest' and refresh_expires_at>now() and client_id=args->>'client_id'
      returning * into credential;
    if not found then return null; end if;
    return jsonb_build_object('can_write',credential.can_write);
  elsif action = 'verify' then
    select * into credential from duo_private.health_oauth_sessions where access_digest=args->>'digest' and access_expires_at>now() and refresh_expires_at>now();
    if not found then return null; end if;
    return jsonb_build_object('actor',credential.owner_id,'can_write',credential.can_write);
  elsif action = 'list' then
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'can_write',can_write,'created_at',created_at) order by created_at desc),'[]'::jsonb)
      into result from duo_private.health_oauth_sessions where owner_id=actor and refresh_expires_at>now();
    return result;
  elsif action = 'disconnect' then
    if actor is null then raise insufficient_privilege; end if;
    perform pg_advisory_xact_lock(hashtextextended(actor::text,77455));
    delete from duo_private.health_oauth_requests where owner_id=actor;
    delete from duo_private.health_oauth_sessions where owner_id=actor;
    return jsonb_build_object('disconnected',true);
  elsif action = 'revoke' then
    delete from duo_private.health_oauth_sessions where (access_digest=args->>'digest' or refresh_digest=args->>'digest') and client_id=args->>'client_id';
    return jsonb_build_object('revoked',true);
  end if;
  raise invalid_parameter_value;
end;
$$;

revoke all on function public.health_oauth(text,jsonb) from public, anon, authenticated;
grant execute on function public.health_oauth(text,jsonb) to service_role;

-- The OAuth grant is checked again for each operation and independently enforces
-- the data owner and the read/create subset, even if an Edge caller is faulty.
create function public.health_oauth_records(token_digest text, operation text, args jsonb) returns jsonb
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
  if operation not in ('history','all','record','batch') or
       (args->>'profile_id')::uuid is distinct from credential.owner_id or
       coalesce((args->>'deleted')::boolean,false)
    then raise insufficient_privilege; end if;

  if operation='record' then
    body:=public.health_dispatch(credential.owner_id,operation,args);
    if body->>'deleted_at' is not null then raise insufficient_privilege; end if;
    return body;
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
