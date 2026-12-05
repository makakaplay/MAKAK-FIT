create schema duo_private;
revoke all on schema duo_private from public, anon, authenticated;

create type duo_private.category as enum (
  'profile', 'active_workout', 'workouts', 'programs', 'records', 'analytics',
  'weight', 'measurements', 'nutrition', 'water', 'sleep', 'wellbeing', 'calendar',
  'goals', 'achievements'
);

create table duo_private.pairs (
  id uuid primary key default gen_random_uuid(),
  issuer uuid not null references auth.users(id) on delete cascade,
  recipient uuid references auth.users(id) on delete cascade,
  invite_hash bytea unique,
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  confirmed_at timestamptz,
  ended_at timestamptz,
  check (issuer <> recipient),
  check (confirmed_at is null or recipient is not null)
);

create table duo_private.memberships (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pair_id uuid not null references duo_private.pairs(id) on delete cascade
);
create index duo_memberships_pair_idx on duo_private.memberships(pair_id);

create table duo_private.grants (
  pair_id uuid not null references duo_private.pairs(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  category duo_private.category not null,
  primary key (pair_id, owner_id, category)
);

alter table duo_private.pairs enable row level security;
alter table duo_private.memberships enable row level security;
alter table duo_private.grants enable row level security;

create function duo_private.duo_issue_invite() returns text
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if actor is null then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
  if exists (select 1 from duo_private.memberships where user_id = actor) then
    raise exception 'DUO_ALREADY_LINKED';
  end if;
  update duo_private.pairs set ended_at = now(), invite_hash = null
    where issuer = actor and confirmed_at is null and ended_at is null;
  insert into duo_private.pairs(issuer, invite_hash)
    values (actor, sha256(convert_to(token, 'UTF8')));
  return token;
end;
$$;

create function duo_private.duo_claim_invite(token text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  claimed uuid;
begin
  if actor is null then raise insufficient_privilege; end if;
  if token is null or token !~ '^[a-f0-9]{64}$' then raise exception 'DUO_INVALID_INVITE'; end if;
  if exists (select 1 from duo_private.memberships where user_id = actor) then
    raise exception 'DUO_ALREADY_LINKED';
  end if;
  update duo_private.pairs set recipient = actor, invite_hash = null
    where invite_hash = sha256(convert_to(token, 'UTF8'))
      and issuer <> actor and recipient is null and confirmed_at is null
      and ended_at is null and expires_at > now()
    returning id into claimed;
  if claimed is null then raise exception 'DUO_INVALID_INVITE'; end if;
  return claimed;
end;
$$;

create function duo_private.duo_confirm_pair(pair uuid, expected_recipient uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  other uuid;
begin
  if actor is null then raise insufficient_privilege; end if;
  select recipient into other from duo_private.pairs
    where id = pair and issuer = actor and recipient = expected_recipient
      and ended_at is null and confirmed_at is null and expires_at > now()
    for update;
  if other is null then raise exception 'DUO_INVALID_PAIR'; end if;
  insert into duo_private.memberships(user_id, pair_id)
    select member, pair from unnest(array[actor, other]) as members(member) order by member;
  update duo_private.pairs set confirmed_at = now() where id = pair;
end;
$$;

create function duo_private.duo_end_pair(pair uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then raise insufficient_privilege; end if;
  update duo_private.pairs set ended_at = now(), invite_hash = null
    where id = pair and ended_at is null and actor in (issuer, recipient);
  if not found then raise exception 'DUO_INVALID_PAIR'; end if;
  delete from duo_private.grants where pair_id = pair;
  delete from duo_private.memberships where pair_id = pair;
end;
$$;

grant usage on schema duo_private to authenticated;

create function public.duo_issue_invite() returns text
language sql security invoker set search_path = ''
as $$ select duo_private.duo_issue_invite() $$;

create function public.duo_claim_invite(token text) returns uuid
language sql security invoker set search_path = ''
as $$ select duo_private.duo_claim_invite(token) $$;

create function public.duo_confirm_pair(pair uuid, expected_recipient uuid) returns void
language sql security invoker set search_path = ''
as $$ select duo_private.duo_confirm_pair(pair, expected_recipient) $$;

create function public.duo_end_pair(pair uuid) returns void
language sql security invoker set search_path = ''
as $$ select duo_private.duo_end_pair(pair) $$;

revoke all on all functions in schema duo_private from public, anon, authenticated;
grant execute on function duo_private.duo_issue_invite(), duo_private.duo_claim_invite(text),
  duo_private.duo_confirm_pair(uuid, uuid), duo_private.duo_end_pair(uuid) to authenticated;
revoke all on function public.duo_issue_invite() from public, anon;
revoke all on function public.duo_claim_invite(text) from public, anon;
revoke all on function public.duo_confirm_pair(uuid, uuid) from public, anon;
revoke all on function public.duo_end_pair(uuid) from public, anon;
grant execute on function public.duo_issue_invite(), public.duo_claim_invite(text),
  public.duo_confirm_pair(uuid, uuid), public.duo_end_pair(uuid) to authenticated;
