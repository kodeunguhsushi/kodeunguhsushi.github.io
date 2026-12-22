begin;

-- Cached versions of the feed get no announcement.
create or replace function public.sushi_birthday_notice()
returns boolean language sql stable security invoker set search_path = ''
as $$ select false; $$;

revoke all on function public.sushi_birthday_notice() from public, anon, authenticated;
grant execute on function public.sushi_birthday_notice() to authenticated;

commit;
