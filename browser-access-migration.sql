-- 005_browser_access.sql
begin;
create extension if not exists pgcrypto with schema extensions;

create table sushi_private.browser_gate (
  singleton boolean primary key default true check (singleton),
  pin_hash text,
  version bigint not null default 0
);
insert into sushi_private.browser_gate default values;

create table sushi_private.browser_passes (
  token_hash bytea primary key,
  version bigint not null,
  expires_at timestamptz not null
);
create table sushi_private.browser_grants (
  session_id uuid primary key,
  token_hash bytea not null references sushi_private.browser_passes (token_hash) on delete cascade
);
create table sushi_private.browser_gate_failures (
  device_uid uuid not null,
  failed_at timestamptz not null default clock_timestamp()
);
create index browser_gate_recent_failures on sushi_private.browser_gate_failures (failed_at);

alter table sushi_private.browser_gate enable row level security;
alter table sushi_private.browser_passes enable row level security;
alter table sushi_private.browser_grants enable row level security;
alter table sushi_private.browser_gate_failures enable row level security;

create function sushi_private.browser_session_id()
returns uuid language sql stable set search_path = ''
as $$
  select nullif(auth.jwt() ->> 'session_id', '')::uuid;
$$;

create function sushi_private.browser_expiration()
returns timestamptz language sql stable security definer set search_path = ''
as $$
  select p.expires_at
  from sushi_private.browser_grants g
  join sushi_private.browser_passes p using (token_hash)
  join sushi_private.browser_gate c on c.version = p.version
  where g.session_id = (select sushi_private.browser_session_id()) and p.expires_at > now();
$$;

create function public.sushi_browser_access()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('required', c.pin_hash is not null, 'expires_at', sushi_private.browser_expiration())
    from sushi_private.browser_gate c where c.singleton;
$$;

create function public.sushi_browser_may_view()
returns boolean language sql stable security definer set search_path = ''
as $$
  select (select pin_hash is null from sushi_private.browser_gate where singleton)
    or sushi_private.browser_expiration() is not null;
$$;

create function sushi_private.issue_browser_pass(p_version bigint)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  token text := encode(extensions.gen_random_bytes(32), 'hex');
  hash bytea := extensions.digest(token, 'sha256');
  expiry timestamptz := now() + interval '12 hours';
begin
  delete from sushi_private.browser_passes where expires_at <= now() or version < p_version;
  insert into sushi_private.browser_passes values (hash, p_version, expiry);
  insert into sushi_private.browser_grants values (sushi_private.browser_session_id(), hash)
    on conflict (session_id) do update set token_hash = excluded.token_hash;
  return jsonb_build_object('result', 'ok', 'token', token, 'expires_at', expiry);
end;
$$;

create function public.sushi_verify_browser_pin(p_pin text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  settings sushi_private.browser_gate%rowtype;
  device uuid := auth.uid();
begin
  if device is null or sushi_private.browser_session_id() is null
      or p_pin is null or p_pin !~ '^[0-9]{4}$' then
    return jsonb_build_object('result', 'invalid');
  end if;
  select * into strict settings from sushi_private.browser_gate where singleton for update;
  if settings.pin_hash is null then return jsonb_build_object('result', 'disabled'); end if;

  delete from sushi_private.browser_gate_failures where failed_at <= now() - interval '1 hour';
  if (select count(*) from sushi_private.browser_gate_failures) >= 20
    or (select count(*) from sushi_private.browser_gate_failures
        where device_uid = device and failed_at > now() - interval '15 minutes') >= 4 then
    return jsonb_build_object('result', 'limited');
  end if;
  if extensions.crypt(p_pin, settings.pin_hash) is distinct from settings.pin_hash then
    insert into sushi_private.browser_gate_failures (device_uid) values (device);
    return jsonb_build_object('result', 'invalid');
  end if;
  delete from sushi_private.browser_gate_failures where device_uid = device;
  return sushi_private.issue_browser_pass(settings.version);
end;
$$;

create function public.sushi_restore_browser_pass(p_token text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  hash bytea;
begin
  if auth.uid() is null or sushi_private.browser_session_id() is null or
      p_token is null or p_token !~ '^[0-9a-f]{64}$' then return false; end if;
  select p.token_hash into hash
    from sushi_private.browser_passes p join sushi_private.browser_gate c on c.version = p.version
    where p.token_hash = extensions.digest(p_token, 'sha256') and p.expires_at > now()
    for key share of p;
  if not found then return false; end if;
  insert into sushi_private.browser_grants values (sushi_private.browser_session_id(), hash)
    on conflict (session_id) do update set token_hash = excluded.token_hash;
  return true;
end;
$$;

create function public.sushi_set_browser_pin(p_pin text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  new_version bigint;
begin
  if public.sushi_is_admin() is not true or sushi_private.browser_session_id() is null then
    raise exception 'Administrator required' using errcode = '42501';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then raise exception 'Enter four digits' using errcode = '22023'; end if;
  update sushi_private.browser_gate
    set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 10)), version = version + 1
    where singleton returning version into new_version;
  delete from sushi_private.browser_gate_failures where failed_at <= clock_timestamp();
  update storage.buckets set public = false where id = 'sushi-photos' and public;
  return sushi_private.issue_browser_pass(new_version);
end;
$$;

revoke all on function public.sushi_browser_access(), public.sushi_browser_may_view(),
  public.sushi_verify_browser_pin(text), public.sushi_restore_browser_pass(text), public.sushi_set_browser_pin(text)
  from public, anon, authenticated;
grant execute on function public.sushi_browser_access(), public.sushi_browser_may_view() to anon, authenticated;
grant execute on function public.sushi_verify_browser_pin(text), public.sushi_restore_browser_pass(text),
  public.sushi_set_browser_pin(text) to authenticated;

create policy "Require a current browser pass" on public.sushi_members as restrictive for all to anon, authenticated
  using ((select public.sushi_browser_may_view())) with check ((select public.sushi_browser_may_view()));
create policy "Require a current browser pass" on public.sushi_content as restrictive for all to anon, authenticated
  using ((select public.sushi_browser_may_view())) with check ((select public.sushi_browser_may_view()));
create policy "Require a current browser pass" on public.sushi_temperatures as restrictive for all to anon, authenticated
  using ((select public.sushi_browser_may_view())) with check ((select public.sushi_browser_may_view()));

create or replace function public.sushi_current_member()
returns uuid language sql stable security definer set search_path = ''
as $$
  select case when not (select public.sushi_browser_may_view()) then null
    when (select public.sushi_is_admin()) then (select auth.uid())
    else (select member_uid from sushi_private.member_sessions where device_uid = (select auth.uid())) end;
$$;

alter function public.sushi_create_member(text,text,smallint,smallint) set schema sushi_private;
alter function public.sushi_member_login(text,smallint,smallint) set schema sushi_private;
alter function public.sushi_approve_member(uuid) set schema sushi_private;
revoke all on function sushi_private.sushi_create_member(text,text,smallint,smallint),
  sushi_private.sushi_member_login(text,smallint,smallint), sushi_private.sushi_approve_member(uuid)
  from public, anon, authenticated;

create function public.sushi_create_member(p_display_name text,p_photo text,p_birth_month smallint,p_birth_day smallint)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.sushi_browser_may_view() then raise exception 'Browser pass required' using errcode = '42501'; end if;
  perform sushi_private.sushi_create_member(p_display_name,p_photo,p_birth_month,p_birth_day);
end;
$$;
create function public.sushi_member_login(p_name text,p_month smallint,p_day smallint)
returns text language sql security definer set search_path = ''
as $$
  select case when public.sushi_browser_may_view()
    then sushi_private.sushi_member_login(p_name,p_month,p_day) else 'access_required' end;
$$;
create function public.sushi_approve_member(p_user_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.sushi_browser_may_view() then raise exception 'Browser pass required' using errcode = '42501'; end if;
  perform sushi_private.sushi_approve_member(p_user_id);
end;
$$;
revoke all on function public.sushi_create_member(text,text,smallint,smallint),
  public.sushi_member_login(text,smallint,smallint), public.sushi_approve_member(uuid)
  from public, anon, authenticated;
grant execute on function public.sushi_create_member(text,text,smallint,smallint),
  public.sushi_member_login(text,smallint,smallint), public.sushi_approve_member(uuid) to authenticated;

create policy "Require the browser pass for private photos" on storage.objects as restrictive
  for all to anon, authenticated
  using (bucket_id <> 'sushi-photos' or (select public.sushi_browser_may_view()))
  with check (bucket_id <> 'sushi-photos' or (select public.sushi_browser_may_view()));

alter policy "Approved members upload their own images" on storage.objects
  with check (bucket_id = 'sushi-photos' and (select public.sushi_can_post())
    and storage.allow_only_operation('object.upload')
    and (storage.foldername(name))[1] = (select public.sushi_current_member())::text);
alter policy "Members can find their own images" on storage.objects
  using (bucket_id = 'sushi-photos' and storage.allow_only_operation('object.delete_many')
    and (storage.foldername(name))[1] = (select public.sushi_current_member())::text);
create policy "Browsers can download approved private photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'sushi-photos' and storage.allow_any_operation(array['object.get_authenticated', 'object.get_authenticated_info']));
commit;
