-- Free-form client fields a row needs to round-trip (e.g. a board tile's dropId).
alter table public.goals add column meta jsonb not null default '{}'::jsonb;
alter table public.pins add column meta jsonb not null default '{}'::jsonb;
