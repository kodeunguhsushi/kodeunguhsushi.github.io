begin;

-- Birthdays are used for member sign-in. Return only a group-level notice.
create or replace function public.sushi_birthday_notice()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when (select public.sushi_browser_may_view()) and (select public.sushi_can_post()) then exists (
      select 1
      from generate_series(0, 7) as notice(offset_days)
      cross join lateral (
        select (current_timestamp at time zone 'Asia/Seoul')::date + notice.offset_days as notice_date
      ) as day
      join sushi_private.birthdays as birthday
        on birthday.birth_month = extract(month from day.notice_date)
        and (
          birthday.birth_day = extract(day from day.notice_date)
          -- In a non-leap year, observe February 29 birthdays on February 28.
          or (birthday.birth_day = 29 and birthday.birth_month = 2
              and extract(day from day.notice_date) = 28
              and extract(month from day.notice_date + 1) = 3)
        )
      join public.sushi_members as member on member.user_id = birthday.user_id
      where member.approved
    )
    else false
  end;
$$;

revoke all on function public.sushi_birthday_notice() from public, anon, authenticated;
grant execute on function public.sushi_birthday_notice() to authenticated;

commit;
