-- The preceding DUO migration defines pairs, memberships and owner grants.
alter table duo_private.grants add column if not exists can_write boolean not null default false;

create table duo_private.health_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  timezone text not null default 'Europe/Minsk',
  birth_date date
);
create table duo_private.health_records (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('body_weight','measurement','meal','water','sleep','workout','recovery','activity')),
  recorded_at timestamptz not null,
  source text not null check (source in ('chatgpt','manual','device','import')),
  confidence text not null check (confidence in ('measured','user_reported','estimated')),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision integer not null default 1,
  deleted_at timestamptz
);
create index health_records_profile_date on duo_private.health_records(profile_id, recorded_at desc, id desc);
create index health_records_profile_type_date on duo_private.health_records(profile_id, type, recorded_at desc);
create table duo_private.health_events (
  record_id uuid not null references duo_private.health_records(id) on delete cascade,
  revision integer not null,
  actor uuid references auth.users(id) on delete set null,
  operation text not null,
  snapshot jsonb not null,
  changed_at timestamptz not null default now(),
  primary key (record_id, revision)
);
create table duo_private.health_operations (
  actor uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  fingerprint bytea not null,
  result jsonb not null,
  primary key (actor, profile_id, key)
);
create table duo_private.health_tokens (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  digest bytea unique not null,
  label text not null,
  can_write boolean not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create table duo_private.health_rate (
  actor uuid primary key references auth.users(id) on delete cascade,
  bucket timestamptz not null,
  hits integer not null
);
alter table duo_private.health_profiles enable row level security;
alter table duo_private.health_records enable row level security;
alter table duo_private.health_events enable row level security;
alter table duo_private.health_operations enable row level security;
alter table duo_private.health_tokens enable row level security;
alter table duo_private.health_rate enable row level security;
revoke all on duo_private.health_profiles, duo_private.health_records, duo_private.health_events,
  duo_private.health_operations, duo_private.health_tokens, duo_private.health_rate from public, anon, authenticated;

create function duo_private.health_category(kind text) returns duo_private.category
language sql immutable set search_path = '' as $$
  select case kind
    when 'body_weight' then 'weight' when 'measurement' then 'measurements' when 'meal' then 'nutrition'
    when 'water' then 'water' when 'sleep' then 'sleep' when 'workout' then 'workouts'
    when 'recovery' then 'wellbeing' when 'activity' then 'analytics'
  end::duo_private.category
$$;

create function duo_private.health_allowed(actor uuid, owner uuid, kind text, write_access boolean)
returns boolean language sql stable set search_path = '' as $$
  select actor = owner or exists (
    select 1 from duo_private.memberships a
    join duo_private.memberships b on b.pair_id = a.pair_id
    join duo_private.grants g on g.pair_id = a.pair_id and g.owner_id = b.user_id
    where a.user_id = actor and b.user_id = owner
      and g.category = duo_private.health_category(kind) and (not write_access or g.can_write)
  )
$$;

create function public.health_token_lookup(token_digest text) returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object('actor', owner_id, 'can_write', can_write)
  from duo_private.health_tokens
  where digest = decode(token_digest, 'hex') and revoked_at is null and expires_at > now()
$$;

create function public.health_rate_limit(actor_id uuid) returns boolean
language sql security definer set search_path = '' as $$
  insert into duo_private.health_rate as rate(actor, bucket, hits) values (actor_id, date_trunc('minute', now()), 1)
  on conflict (actor) do update set
    hits = case when rate.bucket = excluded.bucket then rate.hits + 1 else 1 end,
    bucket = excluded.bucket
  returning hits <= 180
$$;

create function public.health_dispatch(actor_id uuid, operation text, args jsonb) returns jsonb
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
  if operation = 'profiles' then
    select coalesce(jsonb_agg(result order by is_owner desc), '[]'::jsonb) into response
      from (
        select candidate = actor_id as is_owner,
          jsonb_build_object('id', candidate, 'name', coalesce(p.name, case when candidate = actor_id then 'Мой профиль' else 'Партнёр' end),
            'timezone', coalesce(p.timezone, 'Europe/Minsk'), 'own', candidate = actor_id,
            'birth_date', case when candidate = actor_id then p.birth_date end,
            'read', array(select k from unnest(kinds) k where duo_private.health_allowed(actor_id,candidate,k,false)),
            'write', array(select k from unnest(kinds) k where duo_private.health_allowed(actor_id,candidate,k,true))) result
        from (
          select actor_id candidate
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
    insert into duo_private.health_profiles(id,name,timezone,birth_date)
      values(actor_id,args->>'name',args->>'timezone',(args->>'birth_date')::date)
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
            or (r.deleted_at is not null and actor_id = owner_id and coalesce((args->>'deleted')::boolean,false)))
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
      if current_row.deleted_at is not null and actor_id <> owner_id then raise insufficient_privilege; end if;
      return to_jsonb(current_row);
    elsif operation = 'events' then
      if actor_id <> owner_id then raise insufficient_privilege; end if;
      return (select coalesce(jsonb_agg(e order by e.revision desc), '[]'::jsonb) from duo_private.health_events e where e.record_id = current_row.id);
    end if;
    if not duo_private.health_allowed(actor_id,owner_id,current_row.type,true)
      or (operation in ('delete','restore') and actor_id <> owner_id) then raise insufficient_privilege; end if;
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
  if can_restore and actor_id <> owner_id then raise insufficient_privilege; end if;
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

revoke all on function public.health_dispatch(uuid,text,jsonb), public.health_rate_limit(uuid), public.health_token_lookup(text)
  from public, anon, authenticated;
grant execute on function public.health_dispatch(uuid,text,jsonb), public.health_rate_limit(uuid), public.health_token_lookup(text)
  to service_role;
revoke all on function duo_private.health_category(text), duo_private.health_allowed(uuid,uuid,text,boolean)
  from public, anon, authenticated;
