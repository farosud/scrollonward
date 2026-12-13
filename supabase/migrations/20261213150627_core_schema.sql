-- ScrollOnward core schema: profiles, boards, goals, pins, feed events, plan items
-- and a read-only subscription mirror. Every table is owner-only under RLS.
-- Client rows carry a client_id (the id the app made locally) and client_updated_at
-- (the device clock at the edit) for last-write-wins sync; deleted_at is a tombstone.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- profiles: one row per auth user (anonymous users included).
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  city text not null default '',
  locale text not null default 'en',
  languages text[] not null default array['English'],
  age_range text,
  region text not null default 'US' check (region in ('US', 'AR')),
  areas text[] not null default '{}',
  win text,
  why text,
  -- The rest of the onboarding and Profile answers (feel, tastes, reminders, selfie flags...).
  prefs jsonb not null default '{}'::jsonb,
  -- Where the user is in the app: phase, onboarding step.
  progress jsonb not null default '{}'::jsonb,
  client_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.boards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  client_id text not null,
  title text not null default 'My 2027 board',
  client_updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, client_id)
);

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  board_id uuid not null references public.boards (id) on delete cascade,
  client_id text not null,
  taxonomy_id text,
  custom_text text,
  source text not null default 'manual' check (source in ('link', 'photo', 'text', 'voice', 'manual', 'suggested')),
  position integer not null default 0,
  client_updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, client_id),
  constraint goals_has_target check (taxonomy_id is not null or nullif(btrim(custom_text), '') is not null)
);

create table public.pins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  board_id uuid not null references public.boards (id) on delete cascade,
  client_id text not null,
  kind text not null check (kind in ('link', 'photo', 'text', 'voice')),
  -- Client ids of the goals this pin is attached to (empty: a mood picture).
  goal_client_ids text[] not null default '{}',
  url text,
  provider text,
  title text,
  description text,
  author text,
  thumbnail_url text,
  body text,
  transcript text,
  duration_ms integer,
  labels text[] not null default '{}',
  -- Unfurl card (platform, domain, handle, quality...) as the client built it.
  unfurl jsonb,
  position integer not null default 0,
  client_updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, client_id)
);

create table public.feed_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id text not null,
  event text not null check (event in ('seen', 'saved', 'liked', 'hidden')),
  goal_ref text,
  card_type text,
  payload jsonb not null default '{}'::jsonb,
  client_updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, card_id, event)
);

create table public.plan_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  client_id text not null,
  title text not null,
  goal_ref text,
  done boolean not null default false,
  position integer not null default 0,
  client_updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, client_id)
);

-- Mirror of the store subscription. Clients can only read their own row; the
-- RevenueCat webhook (service role, later) writes it.
create table public.subscription_status (
  user_id uuid primary key references auth.users (id) on delete cascade,
  status text not null default 'none' check (status in ('none', 'trial', 'active', 'expired')),
  plan_id text check (plan_id in ('annual', 'monthly', 'winback')),
  store text,
  product_id text,
  entitlement text,
  revenuecat_app_user_id text,
  started_at timestamptz,
  trial_ends_at timestamptz,
  renews_at timestamptz,
  expired_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index goals_board_id_idx on public.goals (board_id);
create index pins_board_id_idx on public.pins (board_id);
create index boards_user_updated_idx on public.boards (user_id, updated_at);
create index goals_user_updated_idx on public.goals (user_id, updated_at);
create index pins_user_updated_idx on public.pins (user_id, updated_at);
create index feed_events_user_updated_idx on public.feed_events (user_id, updated_at);
create index plan_items_user_updated_idx on public.plan_items (user_id, updated_at);

create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger boards_updated_at before update on public.boards for each row execute function public.set_updated_at();
create trigger goals_updated_at before update on public.goals for each row execute function public.set_updated_at();
create trigger pins_updated_at before update on public.pins for each row execute function public.set_updated_at();
create trigger feed_events_updated_at before update on public.feed_events for each row execute function public.set_updated_at();
create trigger plan_items_updated_at before update on public.plan_items for each row execute function public.set_updated_at();
create trigger subscription_status_updated_at before update on public.subscription_status for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.boards enable row level security;
alter table public.goals enable row level security;
alter table public.pins enable row level security;
alter table public.feed_events enable row level security;
alter table public.plan_items enable row level security;
alter table public.subscription_status enable row level security;

-- Owner-only policies. (select auth.uid()) is evaluated once per statement.
create policy "profiles owner select" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "profiles owner insert" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "profiles owner update" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "profiles owner delete" on public.profiles for delete to authenticated using ((select auth.uid()) = id);

create policy "boards owner select" on public.boards for select to authenticated using ((select auth.uid()) = user_id);
create policy "boards owner insert" on public.boards for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "boards owner update" on public.boards for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "boards owner delete" on public.boards for delete to authenticated using ((select auth.uid()) = user_id);

create policy "goals owner select" on public.goals for select to authenticated using ((select auth.uid()) = user_id);
create policy "goals owner insert" on public.goals for insert to authenticated with check (
  (select auth.uid()) = user_id
  and exists (select 1 from public.boards b where b.id = board_id and b.user_id = (select auth.uid()))
);
create policy "goals owner update" on public.goals for update to authenticated using ((select auth.uid()) = user_id) with check (
  (select auth.uid()) = user_id
  and exists (select 1 from public.boards b where b.id = board_id and b.user_id = (select auth.uid()))
);
create policy "goals owner delete" on public.goals for delete to authenticated using ((select auth.uid()) = user_id);

create policy "pins owner select" on public.pins for select to authenticated using ((select auth.uid()) = user_id);
create policy "pins owner insert" on public.pins for insert to authenticated with check (
  (select auth.uid()) = user_id
  and exists (select 1 from public.boards b where b.id = board_id and b.user_id = (select auth.uid()))
);
create policy "pins owner update" on public.pins for update to authenticated using ((select auth.uid()) = user_id) with check (
  (select auth.uid()) = user_id
  and exists (select 1 from public.boards b where b.id = board_id and b.user_id = (select auth.uid()))
);
create policy "pins owner delete" on public.pins for delete to authenticated using ((select auth.uid()) = user_id);

create policy "feed_events owner select" on public.feed_events for select to authenticated using ((select auth.uid()) = user_id);
create policy "feed_events owner insert" on public.feed_events for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "feed_events owner update" on public.feed_events for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "feed_events owner delete" on public.feed_events for delete to authenticated using ((select auth.uid()) = user_id);

create policy "plan_items owner select" on public.plan_items for select to authenticated using ((select auth.uid()) = user_id);
create policy "plan_items owner insert" on public.plan_items for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "plan_items owner update" on public.plan_items for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "plan_items owner delete" on public.plan_items for delete to authenticated using ((select auth.uid()) = user_id);

create policy "subscription_status owner select" on public.subscription_status for select to authenticated using ((select auth.uid()) = user_id);

-- The client reads its subscription row but never writes it.
revoke insert, update, delete, truncate on public.subscription_status from anon, authenticated;
-- Signed-out (anon key, no session) requests get nothing.
revoke all on public.profiles, public.boards, public.goals, public.pins, public.feed_events, public.plan_items, public.subscription_status from anon;
