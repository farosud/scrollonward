-- Per-user rate limits for the `ai` Edge Function.
--
-- One row per user, op and minute. The day's total is the sum of that day's
-- minutes, so the table needs nothing but the columns below. Only the function
-- (service role) can read, write or call any of this: RLS is on with no
-- policies, and the counter function is not executable by anon or
-- authenticated.
--
-- Not applied by CI. Apply it with `supabase db push` (see the README).

create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  op text not null,
  -- The start of the minute, UTC.
  bucket timestamptz not null,
  count int not null default 0,
  primary key (user_id, op, bucket)
);

comment on table public.ai_usage is 'Calls to the ai Edge Function, per user, op and minute. Written only by ai_hit().';

alter table public.ai_usage enable row level security;
-- No policies on purpose: with RLS on, that means no access through the API.
revoke all on table public.ai_usage from anon, authenticated;
grant select, insert, update, delete on table public.ai_usage to service_role;

-- Counts one call and says whether it may go on.
-- Returns 0 when the call was counted, or the number of seconds to wait when
-- the user is over the minute or the day limit (a refused call is not counted).
-- The limits are arguments, so they are tuned in the function's code
-- (supabase/functions/ai/ratelimit.ts) without a migration.
create or replace function public.ai_hit(p_user uuid, p_op text, p_limit_minute int, p_limit_day int)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_minute timestamptz := date_trunc('minute', v_now, 'UTC');
  v_day timestamptz := date_trunc('day', v_now, 'UTC');
  v_in_minute int;
  v_in_day int;
begin
  if p_user is null or p_op is null or p_limit_minute is null or p_limit_day is null then
    raise exception 'ai_hit: every argument is required';
  end if;

  -- One call at a time per user and op, so two calls in the same instant cannot both slip under a limit.
  perform pg_advisory_xact_lock(hashtextextended(p_user::text || ':' || p_op, 0));

  select coalesce(sum(u.count), 0)::int into v_in_day
  from public.ai_usage u
  where u.user_id = p_user and u.op = p_op and u.bucket >= v_day;

  if v_in_day >= p_limit_day then
    return greatest(1, ceil(extract(epoch from (v_day + interval '1 day' - v_now)))::int);
  end if;

  select coalesce(max(u.count), 0)::int into v_in_minute
  from public.ai_usage u
  where u.user_id = p_user and u.op = p_op and u.bucket = v_minute;

  if v_in_minute >= p_limit_minute then
    return greatest(1, ceil(extract(epoch from (v_minute + interval '1 minute' - v_now)))::int);
  end if;

  insert into public.ai_usage as u (user_id, op, bucket, count)
  values (p_user, p_op, v_minute, 1)
  on conflict (user_id, op, bucket) do update set count = u.count + 1;

  -- Yesterday's rows are of no use to anyone: tidy this user's as we go.
  delete from public.ai_usage u
  where u.user_id = p_user and u.op = p_op and u.bucket < v_day - interval '1 day';

  return 0;
end;
$$;

comment on function public.ai_hit(uuid, text, int, int) is 'Counts one ai call for a user. 0 = go on; > 0 = seconds to wait. Service role only.';

revoke all on function public.ai_hit(uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.ai_hit(uuid, text, int, int) to service_role;
