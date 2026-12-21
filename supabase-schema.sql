-- Apply to a new Supabase project in order.

-- 001_members.sql
begin;

create schema sushi_private;
revoke all on schema sushi_private from public, anon, authenticated;

create table sushi_private.administrator (
  user_id uuid primary key references auth.users (id) on delete cascade,
  singleton boolean not null unique default true check (singleton)
);

create table public.sushi_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 24),
  photo text not null default '' check (octet_length(photo) <= 135000),
  approved boolean not null default false,
  created_at timestamptz not null default now()
);

create table sushi_private.birthdays (
  user_id uuid primary key references public.sushi_members (user_id) on delete cascade,
  birth_month smallint not null check (birth_month between 1 and 12),
  birth_day smallint not null check (birth_day between 1 and
    case birth_month when 2 then 29 when 4 then 30 when 6 then 30
      when 9 then 30 when 11 then 30 else 31 end)
);

alter table sushi_private.administrator enable row level security;
alter table sushi_private.birthdays enable row level security;
alter table public.sushi_members enable row level security;
revoke all on public.sushi_members from public, anon, authenticated;
grant select on public.sushi_members to anon, authenticated;

create function public.sushi_is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from sushi_private.administrator where user_id = (select auth.uid()));
$$;
revoke all on function public.sushi_is_admin() from public, anon, authenticated;
grant execute on function public.sushi_is_admin() to authenticated;

create policy "Anyone can view approved member cards"
  on public.sushi_members for select to anon, authenticated using (approved);
create policy "Members can view their own card"
  on public.sushi_members for select to authenticated using ((select auth.uid()) = user_id);
create policy "Administrator can view applications"
  on public.sushi_members for select to authenticated using ((select public.sushi_is_admin()));

create function public.sushi_my_birthday()
returns table (month smallint, day smallint)
language sql stable security definer set search_path = ''
as $$
  select birth_month, birth_day from sushi_private.birthdays where user_id = (select auth.uid());
$$;
revoke all on function public.sushi_my_birthday() from public, anon, authenticated;
grant execute on function public.sushi_my_birthday() to authenticated;

create function public.sushi_create_member(
  p_display_name text, p_photo text, p_birth_month smallint, p_birth_day smallint
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  member_id uuid := auth.uid();
begin
  if member_id is null then
    raise exception 'Sign in to register' using errcode = '42501';
  end if;
  insert into public.sushi_members (user_id, display_name, photo, approved)
    values (member_id, btrim(p_display_name), coalesce(p_photo, ''), public.sushi_is_admin());
  insert into sushi_private.birthdays (user_id, birth_month, birth_day)
    values (member_id, p_birth_month, p_birth_day);
end;
$$;
revoke all on function public.sushi_create_member(text, text, smallint, smallint) from public, anon, authenticated;
grant execute on function public.sushi_create_member(text, text, smallint, smallint) to authenticated;

create function public.sushi_update_member(p_display_name text, p_photo text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.sushi_members set display_name = btrim(p_display_name), photo = coalesce(p_photo, '')
    where user_id = (select auth.uid());
  if not found then
    raise exception 'No account profile' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.sushi_update_member(text, text) from public, anon, authenticated;
grant execute on function public.sushi_update_member(text, text) to authenticated;

create function public.sushi_approve_member(p_user_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.sushi_is_admin() then
    raise exception 'Administrator required' using errcode = '42501';
  end if;
  update public.sushi_members set approved = true where user_id = p_user_id;
end;
$$;
revoke all on function public.sushi_approve_member(uuid) from public, anon, authenticated;
grant execute on function public.sushi_approve_member(uuid) to authenticated;

commit;

-- 002_member_sessions.sql
begin;

create table sushi_private.member_sessions (
  device_uid uuid primary key references auth.users(id) on delete cascade,
  member_uid uuid not null references public.sushi_members(user_id) on delete cascade
);
create index member_sessions_member on sushi_private.member_sessions (member_uid);

create table sushi_private.login_attempts (
  device_uid uuid primary key references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  attempts integer not null
);

alter table sushi_private.member_sessions enable row level security;
alter table sushi_private.login_attempts enable row level security;
alter table sushi_private.birthdays add column login_name text;
update sushi_private.birthdays b set login_name = normalize(lower(m.display_name), NFC)
from public.sushi_members m where m.user_id = b.user_id;
alter table sushi_private.birthdays alter column login_name set not null;
alter table sushi_private.birthdays add unique (login_name, birth_month, birth_day);

create or replace function public.sushi_is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select ((select auth.jwt()) ->> 'is_anonymous') = 'false'
    and exists (select 1 from sushi_private.administrator where user_id = (select auth.uid()));
$$;

create function public.sushi_current_member()
returns uuid language sql stable security definer set search_path = ''
as $$
  select case when (select public.sushi_is_admin()) then (select auth.uid())
    else (select member_uid from sushi_private.member_sessions where device_uid = (select auth.uid())) end;
$$;
revoke all on function public.sushi_current_member() from public, anon, authenticated;
grant execute on function public.sushi_current_member() to authenticated;

alter policy "Members can view their own card" on public.sushi_members
  using ((select public.sushi_current_member()) = user_id);

create or replace function public.sushi_my_birthday()
returns table (month smallint, day smallint)
language sql stable security definer set search_path = ''
as $$
  select birth_month, birth_day from sushi_private.birthdays
  where user_id = (select public.sushi_current_member());
$$;

create or replace function public.sushi_create_member(
  p_display_name text, p_photo text, p_birth_month smallint, p_birth_day smallint
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  member_id uuid := auth.uid();
  admin boolean := coalesce(public.sushi_is_admin(), false);
begin
  if member_id is null or (not admin and ((auth.jwt() ->> 'is_anonymous') is distinct from 'true'))
      or (not admin and public.sushi_current_member() is not null) then
    raise exception 'Sign in to register' using errcode = '42501';
  end if;
  insert into public.sushi_members (user_id, display_name, photo, approved)
    values (member_id, btrim(p_display_name), coalesce(p_photo, ''), admin);
  if not admin then
    insert into sushi_private.birthdays (user_id, birth_month, birth_day, login_name)
      values (member_id, p_birth_month, p_birth_day, normalize(lower(btrim(p_display_name)), NFC));
    insert into sushi_private.member_sessions values (member_id, member_id);
  end if;
end;
$$;

create function public.sushi_member_login(p_name text, p_month smallint, p_day smallint)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  device_id uuid := auth.uid();
  found_id uuid;
  recent_attempts integer;
begin
  if device_id is null or (auth.jwt() ->> 'is_anonymous') is distinct from 'true'
      or public.sushi_current_member() is not null then
    return 'invalid';
  end if;
  insert into sushi_private.login_attempts (device_uid, window_start, attempts)
    values (device_id, now(), 1)
    on conflict (device_uid) do update set
      attempts = case when login_attempts.window_start < now() - interval '15 minutes' then 1
        else least(login_attempts.attempts + 1, 6) end,
      window_start = case when login_attempts.window_start < now() - interval '15 minutes' then now()
        else login_attempts.window_start end
    returning attempts into recent_attempts;
  if recent_attempts > 5 then return 'limited'; end if;

  select b.user_id into found_id from sushi_private.birthdays b
    where b.login_name = normalize(lower(btrim(p_name)), NFC)
      and b.birth_month = p_month and b.birth_day = p_day;
  if found_id is null then return 'invalid'; end if;
  if exists (select 1 from sushi_private.administrator where user_id = found_id) then
    return 'admin_verification';
  end if;

  insert into sushi_private.member_sessions values (device_id, found_id)
    on conflict (device_uid) do nothing;
  return 'ok';
end;
$$;
revoke all on function public.sushi_member_login(text, smallint, smallint) from public, anon, authenticated;
grant execute on function public.sushi_member_login(text, smallint, smallint) to authenticated;

create function public.sushi_end_member_session()
returns void language sql security definer set search_path = ''
as $$
  delete from sushi_private.member_sessions where device_uid = (select auth.uid());
$$;
revoke all on function public.sushi_end_member_session() from public, anon, authenticated;
grant execute on function public.sushi_end_member_session() to authenticated;

create or replace function public.sushi_update_member(p_display_name text, p_photo text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.sushi_members set display_name = btrim(p_display_name), photo = coalesce(p_photo, '')
    where user_id = (select public.sushi_current_member());
  if not found then raise exception 'No account profile' using errcode = '42501'; end if;
end;
$$;

create function public.sushi_can_post()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.sushi_members where user_id = (select public.sushi_current_member()) and approved);
$$;
revoke all on function public.sushi_can_post() from public, anon, authenticated;
grant execute on function public.sushi_can_post() to authenticated;
commit;

-- 003_content.sql
begin;

create table public.sushi_content (
  key text primary key check (char_length(key) between 1 and 250),
  kind text not null check (kind in ('review','topic','review_comment','topic_comment','review_heart','comment_heart','category','seen')),
  parent_key text references public.sushi_content(key) on delete cascade,
  owner_id uuid not null references public.sushi_members(user_id) on delete cascade default public.sushi_current_member(),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 32768),
  created_at timestamptz not null default now(),
  check ((kind in ('review_comment','topic_comment','review_heart','comment_heart')) = (parent_key is not null)),
  check (kind not in ('review_heart','comment_heart') or key = kind || ':' || parent_key || ':' || owner_id::text)
);

create index sushi_content_parent on public.sushi_content(parent_key);
create index sushi_content_owner on public.sushi_content(owner_id);

create function sushi_private.check_content_parent()
returns trigger language plpgsql set search_path = ''
as $$
declare
  parent_kind text;
begin
  if new.parent_key is not null then
    select kind into parent_kind from public.sushi_content where key = new.parent_key;
    if parent_kind is distinct from (case new.kind when 'review_comment' then 'review'
      when 'topic_comment' then 'topic' when 'review_heart' then 'review' else 'review_comment' end) then
      raise exception 'Invalid parent';
    end if;
  end if;
  if tg_op = 'UPDATE' and (old.key, old.owner_id, old.kind, old.parent_key, old.created_at)
    is distinct from (new.key, new.owner_id, new.kind, new.parent_key, new.created_at) then
    raise exception 'Content identity cannot change';
  end if;
  return new;
end;
$$;
create trigger sushi_content_parent_check before insert or update on public.sushi_content
for each row execute function sushi_private.check_content_parent();

alter table public.sushi_content enable row level security;
revoke all on public.sushi_content from public, anon, authenticated;
grant select on public.sushi_content to anon, authenticated;
grant insert (key,kind,parent_key,payload), update (payload), delete on public.sushi_content to authenticated;

create policy "Public feed" on public.sushi_content for select to anon, authenticated using (kind <> 'seen');
create policy "My read receipts" on public.sushi_content for select to authenticated
  using (kind = 'seen' and owner_id = (select public.sushi_current_member()));
create policy "Approved members can create content" on public.sushi_content for insert to authenticated
  with check ((select public.sushi_can_post()) and owner_id = (select public.sushi_current_member()));
create policy "Members can edit their own content" on public.sushi_content for update to authenticated
  using (owner_id = (select public.sushi_current_member()))
  with check ((select public.sushi_can_post()) and owner_id = (select public.sushi_current_member()));
create policy "Approved members can delete their own content" on public.sushi_content for delete to authenticated
  using ((select public.sushi_can_post()) and owner_id = (select public.sushi_current_member()));

create function public.sushi_save_content(p_changes jsonb)
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  change jsonb;
begin
  if not public.sushi_can_post() then raise exception 'Approval required' using errcode = '42501'; end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) > 80 then
    raise exception 'Invalid changes';
  end if;
  for change in select value from jsonb_array_elements(p_changes) loop
    case change ->> 'op'
      when 'create' then
        insert into public.sushi_content (key,kind,parent_key,payload)
          values (change ->> 'key', change ->> 'kind', change ->> 'parent_key', change -> 'payload');
      when 'update' then
        update public.sushi_content set payload = change -> 'payload'
          where key = change ->> 'key' and payload = change -> 'previous';
        if not found then raise exception 'Content changed or unavailable' using errcode = '40001'; end if;
      when 'remove' then
        delete from public.sushi_content where key = change ->> 'key' and payload = change -> 'previous';
        if not found then raise exception 'Content changed or unavailable' using errcode = '40001'; end if;
      else raise exception 'Invalid change';
    end case;
  end loop;
end;
$$;
revoke all on function public.sushi_save_content(jsonb) from public, anon, authenticated;
grant execute on function public.sushi_save_content(jsonb) to authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
  values ('sushi-photos','sushi-photos',true,100000,array['image/jpeg','image/webp']);
create policy "Approved members upload their own images" on storage.objects for insert to authenticated
  with check (bucket_id = 'sushi-photos' and (select public.sushi_can_post())
    and (storage.foldername(name))[1] = (select public.sushi_current_member())::text);
create policy "Members can find their own images" on storage.objects for select to authenticated
  using (bucket_id = 'sushi-photos' and (storage.foldername(name))[1] = (select public.sushi_current_member())::text);
create policy "Members can remove their own images" on storage.objects for delete to authenticated
  using (bucket_id = 'sushi-photos' and (storage.foldername(name))[1] = (select public.sushi_current_member())::text);

commit;

-- 004_temperatures.sql
begin;
create table public.sushi_temperatures (
  user_id uuid primary key references public.sushi_members(user_id) on delete cascade,
  heart_level integer not null default 0 check (heart_level >= 0)
);
alter table public.sushi_temperatures enable row level security;
revoke all on public.sushi_temperatures from public, anon, authenticated;
grant select on public.sushi_temperatures to anon, authenticated;
create policy "View public profile temperature" on public.sushi_temperatures for select to anon, authenticated using (true);

create function sushi_private.record_peak_temperature()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  recipient uuid;
  level integer;
begin
  select owner_id into recipient from public.sushi_content where key = new.parent_key;
  if recipient is null or recipient = new.owner_id then return new; end if;
  insert into public.sushi_temperatures(user_id) values (recipient) on conflict (user_id) do nothing;
  perform 1 from public.sushi_temperatures where user_id = recipient for update;
  select count(*)::integer / 5 into level from public.sushi_content reaction
    join public.sushi_content target on target.key = reaction.parent_key
    where target.owner_id = recipient and reaction.owner_id <> recipient
      and reaction.kind in ('review_heart','comment_heart')
      and target.payload ->> 'deleted' is distinct from 'true';
  update public.sushi_temperatures set heart_level = greatest(heart_level, level) where user_id = recipient;
  return new;
end;
$$;
create trigger sushi_record_temperature after insert on public.sushi_content
for each row when (new.kind in ('review_heart','comment_heart'))
execute function sushi_private.record_peak_temperature();
commit;
