-- A private additional diary belongs to exactly one login. It does not create an auth user.
-- Existing account-backed profile IDs and records stay unchanged.
alter table duo_private.health_profiles
  add column account_owner uuid references auth.users(id) on delete cascade,
  add column chat_allowed boolean not null default false;
update duo_private.health_profiles set account_owner=id;
insert into duo_private.health_profiles(id,name,account_owner)
  select id,'Мой профиль',id from auth.users on conflict(id) do nothing;
alter table duo_private.health_profiles alter column account_owner set not null;
alter table duo_private.health_profiles drop constraint health_profiles_id_fkey;
create unique index health_one_managed_profile on duo_private.health_profiles(account_owner) where id <> account_owner;
alter table duo_private.health_records drop constraint health_records_profile_id_fkey;
alter table duo_private.health_records add constraint health_records_profile_id_fkey
  foreign key (profile_id) references duo_private.health_profiles(id) on delete cascade;
alter table duo_private.health_operations drop constraint health_operations_profile_id_fkey;
alter table duo_private.health_operations add constraint health_operations_profile_id_fkey
  foreign key (profile_id) references duo_private.health_profiles(id) on delete cascade;
create function duo_private.health_controls(actor uuid, target uuid) returns boolean
language sql stable set search_path = '' as $$
  select actor = target or exists (
    select 1 from duo_private.health_profiles p where p.id=target and p.account_owner=actor
  )
$$;
revoke all on function duo_private.health_controls(uuid,uuid) from public, anon, authenticated;

create or replace function duo_private.health_allowed(actor uuid, owner uuid, kind text, write_access boolean)
returns boolean language sql stable set search_path = '' as $$
  select duo_private.health_controls(actor, owner) or exists (
    select 1 from duo_private.memberships a
    join duo_private.memberships b on b.pair_id = a.pair_id
    join duo_private.grants g on g.pair_id = a.pair_id and g.owner_id = b.user_id
    where a.user_id = actor and b.user_id = owner
      and g.category = duo_private.health_category(kind) and (not write_access or g.can_write)
  )
$$;


create or replace function public.health_dispatch(actor_id uuid, operation text, args jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := coalesce((args->>'profile_id')::uuid, actor_id);
  item jsonb;
  current_row duo_private.health_records;
  old_op duo_private.health_operations;
  results jsonb := '[]'::jsonb;
  response jsonb;
  client_key text;
  kind text;
  clock text;
  pair uuid;
  fp bytea;
  desired_deleted boolean;
  movement jsonb;
  position int;
  merged jsonb;
  can_restore boolean;
  kinds constant text[] := array['body_weight','measurement','meal','water','sleep','workout','recovery','activity'];
begin
  if actor_id is null then raise insufficient_privilege; end if;
  if operation='managed_profile_revoke_chat' then
    update duo_private.health_profiles set chat_allowed=false where account_owner=actor_id and id<>actor_id;
    return jsonb_build_object('revoked',true);
  end if;
  if operation='managed_profile_save' then
    if args->'consent' is distinct from 'true'::jsonb then raise insufficient_privilege; end if;
    insert into duo_private.health_profiles(id,name,timezone,account_owner,chat_allowed)
      values(gen_random_uuid(),btrim(args->>'name'),args->>'timezone',actor_id,coalesce((args->>'chat_allowed')::boolean,false))
      on conflict (account_owner) where id <> account_owner do update
        set name=excluded.name,timezone=excluded.timezone,chat_allowed=excluded.chat_allowed
      returning id into owner_id;
    return jsonb_build_object('id',owner_id);
  end if;
  if operation = 'profiles' then
    select coalesce(jsonb_agg(result order by is_owner desc), '[]'::jsonb) into response
      from (
        select candidate = actor_id as is_owner,
          jsonb_build_object('id', candidate, 'name', coalesce(p.name, case when candidate = actor_id then 'Мой профиль' else 'Партнёр' end),
            'timezone', coalesce(p.timezone, 'Europe/Minsk'), 'own', candidate = actor_id,
            'managed', coalesce(p.account_owner = actor_id and p.id <> actor_id,false),
            'chat_allowed', case when p.account_owner = actor_id and p.id <> actor_id then p.chat_allowed end,
            'birth_date', case when candidate = actor_id then p.birth_date end,
            'read', array(select k from unnest(kinds) k where duo_private.health_allowed(actor_id,candidate,k,false)),
            'write', array(select k from unnest(kinds) k where duo_private.health_allowed(actor_id,candidate,k,true))) result
        from (
          select actor_id candidate
          union
          select mp.id from duo_private.health_profiles mp
            where mp.account_owner=actor_id and mp.id<>actor_id and not coalesce((args->>'no_managed')::boolean,false)
          union
          select other.user_id from duo_private.memberships me
          join duo_private.memberships other on other.pair_id = me.pair_id and other.user_id <> me.user_id
          where me.user_id = actor_id and exists (
            select 1 from unnest(kinds) k where duo_private.health_allowed(actor_id,other.user_id,k,false))
        ) candidates left join duo_private.health_profiles p on p.id = candidate
      ) profiles;
    return response;
  end if;
  if operation = 'profile_update' then
    insert into duo_private.health_profiles(id,name,timezone,birth_date,account_owner)
      values(actor_id,args->>'name',args->>'timezone',(args->>'birth_date')::date, actor_id)
      on conflict (id) do update set name = excluded.name, timezone = excluded.timezone,
        birth_date = case when args ? 'birth_date' then excluded.birth_date else health_profiles.birth_date end;
    return jsonb_build_object('saved', true);
  end if;
  if operation = 'pair_status' then
    select jsonb_build_object('pair_id', p.id, 'recipient', case when p.issuer = actor_id then p.recipient end,
      'partner_name', coalesce(u.name, 'Партнёр'), 'issuer', p.issuer = actor_id, 'confirmed', p.confirmed_at is not null,
      'expires_at', p.expires_at, 'permissions', coalesce((select jsonb_agg(jsonb_build_object('type',k,'read',true,'write',g.can_write))
        from unnest(kinds) k join duo_private.grants g on g.pair_id = p.id and g.owner_id = actor_id and g.category = duo_private.health_category(k)), '[]'::jsonb))
    into response from duo_private.pairs p left join duo_private.health_profiles u
      on u.id = case when p.issuer = actor_id then p.recipient else p.issuer end
    where actor_id in (p.issuer,p.recipient) and p.ended_at is null and (p.confirmed_at is not null or p.expires_at > now())
    order by p.confirmed_at desc nulls last, p.expires_at desc limit 1;
    return response;
  end if;
  if operation = 'grants' then
    select p.id into pair from duo_private.memberships m join duo_private.pairs p on p.id = m.pair_id
      where m.user_id = actor_id and p.ended_at is null for update of p;
    if pair is null then raise exception using message = 'PAIR_REQUIRED', errcode = 'P0001'; end if;
    delete from duo_private.grants g where g.pair_id = pair and g.owner_id = actor_id
      and g.category in (select duo_private.health_category(k) from unnest(kinds) k);
    insert into duo_private.grants(pair_id,owner_id,category,can_write)
      select pair,actor_id,duo_private.health_category(value->>'type'),(value->>'write')::boolean
      from jsonb_array_elements(args->'permissions') where (value->>'read')::boolean;
    return jsonb_build_object('saved', true);
  end if;
  if operation = 'tokens' then
    return (select coalesce(jsonb_agg(to_jsonb(t) - 'digest' - 'owner_id' order by t.created_at desc), '[]'::jsonb)
      from duo_private.health_tokens t where t.owner_id = actor_id and t.revoked_at is null and t.expires_at > now());
  elsif operation = 'token_create' then
    perform pg_advisory_xact_lock(hashtextextended(actor_id::text, 701));
    if (select count(*) from duo_private.health_tokens t where t.owner_id = actor_id and t.revoked_at is null and t.expires_at > now()) >= 8 then
      raise exception using message = 'TOO_MANY_KEYS', errcode = 'P0001';
    end if;
    insert into duo_private.health_tokens(owner_id,digest,label,can_write,expires_at)
      values(actor_id,decode(args->>'digest','hex'),args->>'label',(args->>'can_write')::boolean,now()+interval '30 days')
      returning jsonb_build_object('id',id,'expires_at',expires_at) into response;
    return response;
  elsif operation = 'token_revoke' then
    update duo_private.health_tokens t set revoked_at = now() where t.owner_id = actor_id and t.id = (args->>'token_id')::uuid;
    return jsonb_build_object('revoked', true);
  end if;

  if coalesce((args->>'no_managed')::boolean,false) and exists (
    select 1 from duo_private.health_profiles h where h.id=owner_id and h.id<>h.account_owner
  ) then raise insufficient_privilege; end if;
  if owner_id <> actor_id and not exists (
    select 1 from unnest(kinds) k where duo_private.health_allowed(actor_id,owner_id,k,false)
  ) then raise insufficient_privilege; end if;
  if operation in ('history','all') then
    select p.timezone into clock from duo_private.health_profiles p where p.id = owner_id;
    clock := coalesce(clock,'Europe/Minsk');
    return (
      select coalesce(jsonb_agg(to_jsonb(r) order by recorded_at desc,id desc), '[]'::jsonb)
      from (
        select r.* from duo_private.health_records r
        where r.profile_id = owner_id and duo_private.health_allowed(actor_id,owner_id,r.type,false)
          and ((r.deleted_at is null and not coalesce((args->>'deleted')::boolean,false))
            or (r.deleted_at is not null and duo_private.health_controls(actor_id,owner_id) and coalesce((args->>'deleted')::boolean,false)))
          and (args->>'type' is null or r.type = args->>'type')
          and (args->>'from' is null or r.recorded_at >= ((args->>'from')::date::timestamp at time zone clock))
          and (args->>'to' is null or r.recorded_at < (((args->>'to')::date+1)::timestamp at time zone clock))
          and (args->>'q' is null or strpos(lower(r.data::text),lower(args->>'q')) > 0)
          and (args->>'before' is null or (r.recorded_at,r.id) < ((args->>'before')::timestamptz,(args->>'before_id')::uuid))
        order by recorded_at desc,id desc
        limit case when operation='all' then 20001 else least(coalesce((args->>'limit')::int,50),100)+1 end
      ) r);
  end if;
  if operation in ('record','events','update','delete','restore','append','finish') then
    select * into current_row from duo_private.health_records where id = (args->>'record_id')::uuid and profile_id = owner_id;
    if not found or not duo_private.health_allowed(actor_id,owner_id,current_row.type,false) then
      raise exception using message = 'NOT_FOUND', errcode = 'P0001';
    end if;
    if operation = 'record' then
      if current_row.deleted_at is not null and not duo_private.health_controls(actor_id,owner_id) then raise insufficient_privilege; end if;
      return to_jsonb(current_row);
    elsif operation = 'events' then
      if not duo_private.health_controls(actor_id,owner_id) then raise insufficient_privilege; end if;
      return (select coalesce(jsonb_agg(e order by e.revision desc), '[]'::jsonb) from duo_private.health_events e where e.record_id = current_row.id);
    end if;
    if not duo_private.health_allowed(actor_id,owner_id,current_row.type,true)
      or (operation in ('delete','restore') and not duo_private.health_controls(actor_id,owner_id)) then raise insufficient_privilege; end if;
    client_key := args->>'idempotency_key';
    fp := sha256(convert_to(operation || args::text, 'UTF8'));
    perform pg_advisory_xact_lock(hashtextextended(actor_id::text || owner_id::text || client_key, 0));
    select * into old_op from duo_private.health_operations where actor = actor_id and profile_id = owner_id and key = client_key;
    if found then
      if old_op.fingerprint <> fp then raise exception using message = 'IDEMPOTENCY_CONFLICT', errcode = 'P0001'; end if;
      return old_op.result;
    end if;
    item := args->'record';
    if operation = 'update' and (item->>'type' is distinct from current_row.type or (item->>'profile_id')::uuid <> owner_id) then
      raise exception using message = 'TYPE_MISMATCH', errcode = 'P0001';
    end if;
    if operation in ('append','finish') then
      if current_row.type <> 'workout' or current_row.data->>'status' <> 'open' then
        raise exception using message = 'WORKOUT_CLOSED', errcode = 'P0001';
      end if;
      merged := current_row.data->'exercises';
      if operation = 'append' then
        for movement in select value from jsonb_array_elements(args->'exercises') loop
          select (e.ord-1)::int into position from jsonb_array_elements(merged) with ordinality e(value,ord)
            where e.value->>'exercise_id'=movement->>'exercise_id' and e.value->>'equipment'=movement->>'equipment'
              and e.value->>'mode'=movement->>'mode' and lower(e.value->>'name')=lower(movement->>'name') limit 1;
          if position is null then
            merged := merged || jsonb_build_array(movement);
          else
            merged := jsonb_set(merged,array[position::text,'sets'],(merged->position->'sets') || (movement->'sets'));
            if jsonb_array_length(merged->position->'sets') > 100 then raise invalid_parameter_value; end if;
          end if;
        end loop;
        if jsonb_array_length(merged) > 80 then raise invalid_parameter_value; end if;
        item := jsonb_build_object('data',jsonb_set(current_row.data,'{exercises}',merged));
      else
        if (args->>'ended_at')::timestamptz < current_row.recorded_at then raise invalid_parameter_value; end if;
        item := jsonb_build_object('data',current_row.data || jsonb_strip_nulls(jsonb_build_object('status','finished',
          'ended_at',args->>'ended_at','duration_seconds',coalesce((args->>'duration_seconds')::int,
            case when (args->>'ended_at')::timestamptz-current_row.recorded_at <= interval '24 hours'
              then extract(epoch from (args->>'ended_at')::timestamptz-current_row.recorded_at)::int end),
          'difficulty',(args->>'difficulty')::int,'wellbeing',(args->>'wellbeing')::int,'note',args->>'note')));
      end if;
    end if;
    desired_deleted := operation = 'restore';
    update duo_private.health_records set
      data = coalesce(item->'data',data),
      recorded_at = case when operation='update' then (item->>'recorded_at')::timestamptz else recorded_at end,
      confidence = case when operation='update' then item->>'confidence' else confidence end,
      deleted_at = case when operation='delete' then now() else null end,
      revision = revision + 1, updated_at = clock_timestamp()
    where id = current_row.id and revision = (args->>'revision')::int and (deleted_at is not null) = desired_deleted
      returning * into current_row;
    if not found then raise exception using message = 'REVISION_CONFLICT', errcode = 'P0001'; end if;
    insert into duo_private.health_events values (current_row.id,current_row.revision,actor_id,operation,to_jsonb(current_row),now());
    response := to_jsonb(current_row);
    insert into duo_private.health_operations values(actor_id,owner_id,client_key,fp,response);
    return response;
  end if;
  if operation <> 'batch' then raise invalid_parameter_value; end if;
  can_restore := coalesce((args->>'restore')::boolean,false);
  if can_restore and not duo_private.health_controls(actor_id,owner_id) then raise insufficient_privilege; end if;
  if actor_id=owner_id then
    insert into duo_private.health_profiles (id,name,account_owner) values (actor_id,'Мой профиль',actor_id)
      on conflict (id) do nothing;
  end if;
  -- Serialize writes per profile to keep mixed batches atomic and avoid lock-order deadlocks.
  perform pg_advisory_xact_lock(hashtextextended(owner_id::text, 402));
  for item in select value from jsonb_array_elements(args->'records') loop
    kind := item->>'type';
    if (item->>'profile_id')::uuid is distinct from owner_id or not duo_private.health_allowed(actor_id,owner_id,kind,true)
      then raise insufficient_privilege; end if;
    client_key := item->>'idempotency_key';
    fp := sha256(convert_to('create'||item::text, 'UTF8'));
    perform pg_advisory_xact_lock(hashtextextended(actor_id::text||owner_id::text||client_key,0));
    select * into old_op from duo_private.health_operations where actor=actor_id and profile_id=owner_id and key=client_key;
    if found then
      if old_op.fingerprint <> fp then raise exception using message = 'IDEMPOTENCY_CONFLICT', errcode = 'P0001'; end if;
      results := results || jsonb_build_array(old_op.result);
    else
      if can_restore then
        select * into current_row from duo_private.health_records
          where profile_id=owner_id and type=kind and recorded_at=(item->>'recorded_at')::timestamptz
            and data=item->'data' and confidence=item->>'confidence'
          order by deleted_at nulls first limit 1;
      else
        current_row := null;
      end if;
      if current_row.id is null then
        insert into duo_private.health_records(profile_id,type,recorded_at,source,confidence,data,idempotency_key)
          values(owner_id,kind,(item->>'recorded_at')::timestamptz,item->>'source',item->>'confidence',item->'data',client_key)
          returning * into current_row;
        insert into duo_private.health_events values(current_row.id,current_row.revision,actor_id,'create',to_jsonb(current_row),now());
      end if;
      response := to_jsonb(current_row);
      results := results || jsonb_build_array(response);
      insert into duo_private.health_operations values(actor_id,owner_id,client_key,fp,response);
    end if;
  end loop;
  return results;
end
$$;

create or replace function public.health_oauth_records(token_digest text, operation text, args jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  credential duo_private.health_oauth_sessions;
  body jsonb;
  target_id uuid;

begin
  select * into credential from duo_private.health_oauth_sessions
    where access_digest=token_digest and access_expires_at>now() and refresh_expires_at>now()
    for share;
  if not found then raise insufficient_privilege; end if;

  if operation='profiles' then
    select coalesce(jsonb_agg(item - 'birth_date'),'[]'::jsonb) into body
      from jsonb_array_elements(public.health_dispatch(credential.owner_id,'profiles','{}'::jsonb)) as profiles(item)
      where item->>'id'=credential.owner_id::text
         or (item->'managed'='true'::jsonb and item->'chat_allowed'='true'::jsonb);
    return body;
  end if;
  target_id := (args->>'profile_id')::uuid;
  if target_id is null then raise insufficient_privilege; end if;
  if target_id<>credential.owner_id then
    perform 1 from duo_private.health_profiles p
      where p.id=target_id and p.account_owner=credential.owner_id and p.chat_allowed
      for share;
    if not found then raise insufficient_privilege; end if;
  end if;
  if operation not in ('history','all','record','batch','update','delete','restore','append','finish') or
       coalesce((args->>'deleted')::boolean,false)
    then raise insufficient_privilege; end if;

  if operation='record' then
    body:=public.health_dispatch(credential.owner_id,operation,args);
    if body->>'deleted_at' is not null then raise insufficient_privilege; end if;
    return body;
  elsif operation in ('update','delete','restore','append','finish') then
    if not credential.can_write or not credential.can_edit or
      (operation in ('delete','restore') and args->'confirm' is distinct from 'true'::jsonb) or
      (operation='update' and (args->'record'->>'profile_id')::uuid is distinct from target_id)
      then raise insufficient_privilege; end if;
  elsif operation='batch' then
    if not credential.can_write or coalesce((args->>'restore')::boolean,false) or (
      select exists (select 1 from jsonb_array_elements(args->'records') r(record)
        where record->>'source' is distinct from 'chatgpt' or (record->>'profile_id')::uuid is distinct from target_id)
      ) then raise insufficient_privilege; end if;
  end if;

  return public.health_dispatch(credential.owner_id,operation,args);
end;
$$;
