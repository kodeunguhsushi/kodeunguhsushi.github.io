begin;

-- Bundle the existing reads into one round trip while applying the caller's RLS policies.
create or replace function public.sushi_feed_startup()
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  access_status jsonb := public.sushi_browser_access();
  member_account uuid;
begin
  if coalesce((access_status->>'required')::boolean, true) and access_status->>'expires_at' is null then
    return jsonb_build_object('access', access_status);
  end if;

  if auth.uid() is not null then
    member_account := public.sushi_current_member();
  end if;

  return jsonb_build_object(
      'access', access_status,
      'account', member_account,
      'items', coalesce((
        select jsonb_agg(item order by item.key)
        from (
          select key, kind, parent_key, owner_id, payload, created_at
          from public.sushi_content
          order by key
          limit 101
        ) as item
      ), '[]'::jsonb),
      'profiles', coalesce((
        select jsonb_agg(profile order by profile.user_id)
        from (
          select user_id, display_name, photo, approved, created_at
          from public.sushi_members
          order by user_id
          limit 101
        ) as profile
      ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.sushi_feed_startup() from public;
grant execute on function public.sushi_feed_startup() to anon, authenticated;

commit;
