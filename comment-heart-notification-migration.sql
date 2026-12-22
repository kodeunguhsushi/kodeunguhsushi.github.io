begin;

-- Keep the time unknown for reactions already stored before this change.
alter table public.sushi_topic_comment_hearts add column if not exists created_at timestamptz;
alter table public.sushi_topic_comment_hearts alter column created_at set default now();

commit;
