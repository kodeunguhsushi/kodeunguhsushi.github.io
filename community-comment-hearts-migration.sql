begin;

create table public.sushi_topic_comment_hearts (
  comment_key text not null references public.sushi_content(key) on delete cascade
    check (comment_key like 'topic_comment:%'),
  owner_id uuid not null default public.sushi_current_member()
    references public.sushi_members(user_id) on delete cascade,
  key text generated always as (comment_key || ':' || owner_id::text) stored primary key,
  unique (comment_key, owner_id)
);

alter table public.sushi_topic_comment_hearts enable row level security;
revoke all on public.sushi_topic_comment_hearts from public, anon, authenticated;
grant select on public.sushi_topic_comment_hearts to anon, authenticated;
grant insert (comment_key), delete on public.sushi_topic_comment_hearts to authenticated;

create policy "Read hearts on community comments" on public.sushi_topic_comment_hearts
  for select to anon, authenticated
  using ((select public.sushi_browser_may_view()) and exists (
    select 1 from public.sushi_content as comment
    where comment.key = sushi_topic_comment_hearts.comment_key
      and comment.kind = 'topic_comment'
      and comment.payload ->> 'deleted' is distinct from 'true'
  ));

create policy "Add your own community comment heart" on public.sushi_topic_comment_hearts
  for insert to authenticated
  with check ((select public.sushi_can_post()) and owner_id = (select public.sushi_current_member())
    and exists (
      select 1 from public.sushi_content as comment
      where comment.key = sushi_topic_comment_hearts.comment_key
        and comment.kind = 'topic_comment'
        and comment.payload ->> 'deleted' is distinct from 'true'
    ));

create policy "Remove your own community comment heart" on public.sushi_topic_comment_hearts
  for delete to authenticated
  using ((select public.sushi_can_post()) and owner_id = (select public.sushi_current_member()));

commit;
