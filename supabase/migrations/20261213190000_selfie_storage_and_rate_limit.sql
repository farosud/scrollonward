-- Private storage and per-user rate limits for the `selfie` Edge Function.
--
-- Not applied by CI and not applied by the agent that wrote it: the owner runs
-- `supabase db push` (see supabase/functions/selfie/README.md).
--
-- 1. The `selfies` bucket: private. A user can put photos only into
--    <their user id>/photos/, and can read and delete anything under
--    <their user id>/ (their photos and their results). The function (service
--    role) writes the results into <their user id>/results/ and signs links.
-- 2. `selfie_usage` and `selfie_hit`: images spent per user and hour. Only the
--    function (service role) can read, write or call any of it.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('selfies', 'selfies', false, 6000000, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "selfies: owner can add photos" on storage.objects;
create policy "selfies: owner can add photos" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'selfies'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (storage.foldername(name))[2] = 'photos'
  );

drop policy if exists "selfies: owner can read own files" on storage.objects;
create policy "selfies: owner can read own files" on storage.objects
  for select to authenticated
  using (bucket_id = 'selfies' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "selfies: owner can delete own files" on storage.objects;
create policy "selfies: owner can delete own files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'selfies' and (storage.foldername(name))[1] = (select auth.uid())::text);

create table if not exists public.selfie_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The start of the hour, UTC.
  bucket timestamptz not null,
  -- Images made (one future-you set of four is 4).
  count int not null default 0,
  primary key (user_id, bucket)
);

comment on table public.selfie_usage is 'Images requested from the selfie Edge Function, per user and hour. Written only by selfie_hit().';

alter table public.selfie_usage enable row level security;
-- No policies on purpose: with RLS on, that means no access through the API.
revoke all on table public.selfie_usage from anon, authenticated;
grant select, insert, update, delete on table public.selfie_usage to service_role;

-- Counts p_cost images and says whether the call may go on.
-- Returns 0 when counted, or the seconds to wait when the user would go over the
-- hour or the day limit (a refused call is not counted). The limits are
-- arguments, so they are tuned in supabase/functions/selfie/ratelimit.ts
-- without a migration.
create or replace function public.selfie_hit(p_user uuid, p_cost int, p_limit_hour int, p_limit_day int)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_hour timestamptz := date_trunc('hour', v_now, 'UTC');
  v_day timestamptz := date_trunc('day', v_now, 'UTC');
  v_in_hour int;
  v_in_day int;
begin
  if p_user is null or p_cost is null or p_limit_hour is null or p_limit_day is null then
    raise exception 'selfie_hit: every argument is required';
  end if;
  if p_cost < 1 or p_cost > 16 then
    raise exception 'selfie_hit: cost out of range';
  end if;

  -- One call at a time per user, so two calls in the same instant cannot both slip under a limit.
  perform pg_advisory_xact_lock(hashtextextended('selfie:' || p_user::text, 0));

  select coalesce(sum(u.count), 0)::int into v_in_day
  from public.selfie_usage u
  where u.user_id = p_user and u.bucket >= v_day;

  if v_in_day + p_cost > p_limit_day then
    return greatest(1, ceil(extract(epoch from (v_day + interval '1 day' - v_now)))::int);
  end if;

  select coalesce(max(u.count), 0)::int into v_in_hour
  from public.selfie_usage u
  where u.user_id = p_user and u.bucket = v_hour;

  if v_in_hour + p_cost > p_limit_hour then
    return greatest(1, ceil(extract(epoch from (v_hour + interval '1 hour' - v_now)))::int);
  end if;

  insert into public.selfie_usage as u (user_id, bucket, count)
  values (p_user, v_hour, p_cost)
  on conflict (user_id, bucket) do update set count = u.count + p_cost;

  -- Old rows are of no use to anyone: tidy this user's as we go.
  delete from public.selfie_usage u
  where u.user_id = p_user and u.bucket < v_day - interval '1 day';

  return 0;
end;
$$;

comment on function public.selfie_hit(uuid, int, int, int) is 'Counts selfie images for a user. 0 = go on; > 0 = seconds to wait. Service role only.';

revoke all on function public.selfie_hit(uuid, int, int, int) from public, anon, authenticated;
grant execute on function public.selfie_hit(uuid, int, int, int) to service_role;
