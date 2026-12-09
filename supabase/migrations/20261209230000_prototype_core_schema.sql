-- =============================================================================
-- Trainly prototype: core schema
--
-- Scope: trainers, clients, availability, blocked periods, training sessions,
--        booking requests (new bookings and change requests).
-- Later:  memberships, payments and workout programs attach to these tables
--        (see docs/database-schema.md).
--
-- Conventions
--   * Every business table carries trainer_id: the workspace that owns the row.
--   * Instants are stored as timestamptz (an absolute moment). Recurring working
--     hours are stored as local clock times and read in the trainer's timezone
--     (default Europe/Prague), so daylight-saving changes are handled.
--   * Status values are stable English codes; the app translates them for
--     display (en now, ru and cs later).
--   * Clients only read tables. Every client action (booking, change request,
--     withdraw, accepting an invite) goes through a function that checks the
--     rules in one transaction.
--   * Double booking is prevented inside the database, not only in the app.
-- =============================================================================

create extension if not exists btree_gist with schema extensions;

-- Helper functions used by security rules live here. This schema is not
-- exposed through the Data API.
create schema if not exists private;
grant usage on schema private to authenticated;

-- -----------------------------------------------------------------------------
-- Code lists
-- -----------------------------------------------------------------------------
create type public.app_locale            as enum ('en', 'ru', 'cs');
create type public.booking_mode          as enum ('automatic', 'manual');
create type public.client_status         as enum ('active', 'inactive');
create type public.session_status        as enum ('confirmed', 'completed', 'cancelled', 'no_show');
create type public.session_origin        as enum ('trainer', 'client_auto_booking', 'request_approval');
create type public.cancelled_by          as enum ('trainer', 'client');
create type public.booking_request_kind  as enum ('new', 'change');
create type public.booking_request_status as enum ('pending', 'approved', 'rejected', 'expired', 'withdrawn');

-- -----------------------------------------------------------------------------
-- Shared trigger: keep updated_at current
-- -----------------------------------------------------------------------------
create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- -----------------------------------------------------------------------------
-- profiles: one row per login (auth.users), for anyone, trainer or client
-- -----------------------------------------------------------------------------
create table public.profiles (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  full_name   text,
  locale      public.app_locale not null default 'en',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
comment on table public.profiles is 'Personal settings of a login (trainer or client), e.g. interface language.';

create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();

-- Create the profile automatically when someone signs up.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id, full_name)
  values (new.id, nullif(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (user_id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- -----------------------------------------------------------------------------
-- trainers: the workspace and its booking rules
-- -----------------------------------------------------------------------------
create table public.trainers (
  id                          uuid primary key default gen_random_uuid(),
  user_id                     uuid not null unique references auth.users (id) on delete restrict,
  display_name                text not null check (length(trim(display_name)) > 0),
  business_name               text,
  phone                       text,
  timezone                    text not null default 'Europe/Prague',
  default_locale              public.app_locale not null default 'en',
  currency                    char(3) not null default 'CZK',
  booking_mode                public.booking_mode not null default 'manual',
  default_session_minutes     int not null default 60  check (default_session_minutes between 10 and 480),
  buffer_minutes              int not null default 0   check (buffer_minutes between 0 and 240),
  slot_interval_minutes       int not null default 30  check (slot_interval_minutes between 5 and 240),
  min_booking_notice_minutes  int not null default 120 check (min_booking_notice_minutes between 0 and 20160),
  max_booking_horizon_days    int not null default 60  check (max_booking_horizon_days between 1 and 365),
  request_hold_hours          int not null default 24  check (request_hold_hours between 1 and 168),
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now()
);
comment on table public.trainers is 'One trainer workspace. Owns all business data through trainer_id.';
comment on column public.trainers.request_hold_hours is 'How long a pending booking or change request holds its slot.';
comment on column public.trainers.buffer_minutes is 'Minimum gap between sessions when clients book.';

create trigger trainers_updated_at before update on public.trainers
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- clients: a client card inside one trainer's workspace
--   This is also the trainer-client relationship: one row per (trainer, person).
--   The same login (user_id) can later hold cards with several trainers, and
--   each trainer only sees their own card.
-- -----------------------------------------------------------------------------
create table public.clients (
  id                  uuid primary key default gen_random_uuid(),
  trainer_id          uuid not null references public.trainers (id) on delete cascade,
  user_id             uuid references auth.users (id) on delete set null,
  full_name           text not null check (length(trim(full_name)) > 0),
  email               text,
  phone               text,
  preferred_locale    public.app_locale,
  status              public.client_status not null default 'active',
  invite_token_hash   bytea,
  invite_expires_at   timestamptz,
  joined_at           timestamptz,
  deactivated_at      timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (trainer_id, id),
  unique (trainer_id, user_id)
);
create unique index clients_trainer_email_uq on public.clients (trainer_id, lower(email)) where email is not null;
create unique index clients_invite_token_uq on public.clients (invite_token_hash) where invite_token_hash is not null;
create index clients_user_id_idx on public.clients (user_id) where user_id is not null;
comment on table public.clients is 'Client card in a trainer workspace (= trainer-client relationship). user_id is set when the client accepts the invite.';

create trigger clients_updated_at before update on public.clients
  for each row execute function private.set_updated_at();

-- Private trainer notes about a client (kept out of the clients table because
-- clients can read their own card).
create table public.client_notes (
  id          uuid primary key default gen_random_uuid(),
  trainer_id  uuid not null,
  client_id   uuid not null,
  body        text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  foreign key (trainer_id, client_id) references public.clients (trainer_id, id) on delete cascade
);
create index client_notes_client_idx on public.client_notes (client_id);

create trigger client_notes_updated_at before update on public.client_notes
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- training_types: e.g. "Personal training 60 min", "Assessment"
-- -----------------------------------------------------------------------------
create table public.training_types (
  id                uuid primary key default gen_random_uuid(),
  trainer_id        uuid not null references public.trainers (id) on delete cascade,
  name              text not null check (length(trim(name)) > 0),
  duration_minutes  int not null check (duration_minutes between 10 and 480),
  color             text,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (trainer_id, id)
);

create trigger training_types_updated_at before update on public.training_types
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- availability_rules: recurring working hours (local time, trainer timezone)
-- -----------------------------------------------------------------------------
create table public.availability_rules (
  id          uuid primary key default gen_random_uuid(),
  trainer_id  uuid not null references public.trainers (id) on delete cascade,
  weekday     smallint not null check (weekday between 1 and 7),   -- ISO: 1 = Monday ... 7 = Sunday
  start_time  time not null,
  end_time    time not null,
  valid_from  date,
  valid_to    date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (start_time < end_time),
  check (valid_from is null or valid_to is null or valid_from <= valid_to)
);
create index availability_rules_trainer_idx on public.availability_rules (trainer_id, weekday);
comment on table public.availability_rules is 'Recurring weekly working hours, as local clock times in the trainer timezone.';

create trigger availability_rules_updated_at before update on public.availability_rules
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- blocked_periods: holidays, breaks, any time the trainer is unavailable
-- -----------------------------------------------------------------------------
create table public.blocked_periods (
  id          uuid primary key default gen_random_uuid(),
  trainer_id  uuid not null references public.trainers (id) on delete cascade,
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  period      tstzrange generated always as (tstzrange(starts_at, ends_at, '[)')) stored,
  reason      text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (starts_at < ends_at)
);
create index blocked_periods_trainer_period_idx on public.blocked_periods using gist (trainer_id, period);

create trigger blocked_periods_updated_at before update on public.blocked_periods
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- training_sessions: the official appointments
-- -----------------------------------------------------------------------------
create table public.training_sessions (
  id                    uuid primary key default gen_random_uuid(),
  trainer_id            uuid not null references public.trainers (id) on delete cascade,
  client_id             uuid not null,
  training_type_id      uuid,
  starts_at             timestamptz not null,
  ends_at               timestamptz not null,
  time_range            tstzrange generated always as (tstzrange(starts_at, ends_at, '[)')) stored,
  status                public.session_status not null default 'confirmed',
  origin                public.session_origin not null default 'trainer',
  location              text,
  notes                 text,          -- visible to the client
  cancelled_at          timestamptz,
  cancelled_by          public.cancelled_by,
  cancellation_reason   text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (trainer_id, id),
  foreign key (trainer_id, client_id) references public.clients (trainer_id, id) on delete restrict,
  foreign key (trainer_id, training_type_id) references public.training_types (trainer_id, id),
  check (starts_at < ends_at),
  check ((status = 'cancelled') = (cancelled_at is not null)),
  -- Rule 3: no two active sessions of the same trainer may overlap.
  -- Enforced by the database itself, also under concurrent requests.
  constraint training_sessions_no_overlap
    exclude using gist (trainer_id with =, time_range with &&) where (status <> 'cancelled')
);
create index training_sessions_client_idx on public.training_sessions (client_id, starts_at);
create index training_sessions_trainer_start_idx on public.training_sessions (trainer_id, starts_at);
comment on table public.training_sessions is 'Official appointments. Never deleted: cancel instead, so history stays auditable.';
comment on column public.training_sessions.notes is 'Shown to the client. Private notes belong in client_notes.';

create trigger training_sessions_updated_at before update on public.training_sessions
  for each row execute function private.set_updated_at();

-- Fill in / clear the cancellation timestamp when the status changes.
create function private.stamp_session_cancellation() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'cancelled' then
    new.cancelled_at := coalesce(new.cancelled_at, now());
    new.cancelled_by := coalesce(new.cancelled_by, 'trainer');
  else
    new.cancelled_at := null;
    new.cancelled_by := null;
  end if;
  return new;
end $$;

create trigger training_sessions_stamp_cancellation
  before insert or update of status on public.training_sessions
  for each row execute function private.stamp_session_cancellation();

-- -----------------------------------------------------------------------------
-- booking_requests: new-booking requests and change requests
--   A pending request holds its requested slot until expires_at.
--   A change request never touches the session until it is approved.
-- -----------------------------------------------------------------------------
create table public.booking_requests (
  id                    uuid primary key default gen_random_uuid(),
  trainer_id            uuid not null references public.trainers (id) on delete cascade,
  client_id             uuid not null,
  kind                  public.booking_request_kind not null,
  session_id            uuid,          -- the session to move (change requests only)
  training_type_id      uuid,
  requested_starts_at   timestamptz not null,
  requested_ends_at     timestamptz not null,
  requested_range       tstzrange generated always as (tstzrange(requested_starts_at, requested_ends_at, '[)')) stored,
  original_starts_at    timestamptz,   -- snapshot of the session time when a change was requested
  original_ends_at      timestamptz,
  status                public.booking_request_status not null default 'pending',
  expires_at            timestamptz not null,
  client_note           text,
  trainer_note          text,
  decided_at            timestamptz,
  decided_by            uuid references auth.users (id) on delete set null,
  resulting_session_id  uuid,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  foreign key (trainer_id, client_id) references public.clients (trainer_id, id) on delete restrict,
  foreign key (trainer_id, session_id) references public.training_sessions (trainer_id, id),
  foreign key (trainer_id, resulting_session_id) references public.training_sessions (trainer_id, id),
  foreign key (trainer_id, training_type_id) references public.training_types (trainer_id, id),
  check (requested_starts_at < requested_ends_at),
  check ((kind = 'change') = (session_id is not null)),
  check ((status = 'pending') = (decided_at is null)),
  -- Two pending requests can never hold overlapping time for one trainer.
  constraint booking_requests_no_overlapping_holds
    exclude using gist (trainer_id with =, requested_range with &&) where (status = 'pending')
);
-- A session can have at most one pending change request.
create unique index booking_requests_one_pending_change_uq
  on public.booking_requests (session_id) where kind = 'change' and status = 'pending';
create index booking_requests_trainer_status_idx on public.booking_requests (trainer_id, status, requested_starts_at);
create index booking_requests_client_idx on public.booking_requests (client_id, created_at desc);
comment on table public.booking_requests is 'Client requests for a new session or to move one. Has its own lifecycle, separate from session status.';

create trigger booking_requests_updated_at before update on public.booking_requests
  for each row execute function private.set_updated_at();

-- =============================================================================
-- Double-booking protection across sessions and pending requests
--
-- Each table has its own exclusion constraint (above). Overlaps BETWEEN the two
-- tables are checked by triggers that first take a per-trainer lock, so two
-- simultaneous bookings for the same trainer are handled one after the other.
-- (Generated range columns are not filled yet inside BEFORE triggers, so the
-- triggers build the range from the start and end columns.)
-- =============================================================================
create function private.lock_trainer_calendar(p_trainer_id uuid) returns void
language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('trainer-calendar:' || p_trainer_id::text, 0));
$$;

-- Mark requests whose hold has run out as expired.
create function private.expire_stale_requests(p_trainer_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.booking_requests
     set status = 'expired', decided_at = now()
   where trainer_id = p_trainer_id
     and status = 'pending'
     and expires_at <= now();
$$;

create function private.guard_request_hold() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'pending' then
    return new;
  end if;

  perform private.lock_trainer_calendar(new.trainer_id);
  perform private.expire_stale_requests(new.trainer_id);

  if exists (
    select 1 from public.training_sessions s
     where s.trainer_id = new.trainer_id
       and s.status <> 'cancelled'
       and s.time_range && tstzrange(new.requested_starts_at, new.requested_ends_at, '[)')
       and s.id is distinct from new.session_id     -- a change may overlap its own session
  ) then
    raise exception 'The requested time overlaps an existing session'
      using errcode = '23P01', hint = 'slot_taken';
  end if;
  return new;
end $$;

create trigger booking_requests_guard_hold
  before insert or update of requested_starts_at, requested_ends_at, status on public.booking_requests
  for each row execute function private.guard_request_hold();

create function private.guard_session_slot() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'cancelled' then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and new.starts_at = old.starts_at and new.ends_at = old.ends_at
     and old.status <> 'cancelled' then
    return new;  -- time unchanged, nothing to check
  end if;

  perform private.lock_trainer_calendar(new.trainer_id);

  if exists (
    select 1 from public.booking_requests r
     where r.trainer_id = new.trainer_id
       and r.status = 'pending'
       and r.expires_at > now()
       and r.requested_range && tstzrange(new.starts_at, new.ends_at, '[)')
       and r.session_id is distinct from new.id
  ) then
    raise exception 'The time is held by a pending booking request'
      using errcode = '23P01', hint = 'slot_held_by_request';
  end if;
  return new;
end $$;

create trigger training_sessions_guard_slot
  before insert or update of starts_at, ends_at, status on public.training_sessions
  for each row execute function private.guard_session_slot();

-- When a session is cancelled, close any pending change request for it.
create function private.close_requests_of_cancelled_session() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.booking_requests
     set status = 'rejected', decided_at = now(),
         trainer_note = coalesce(trainer_note, 'Session was cancelled')
   where session_id = new.id and status = 'pending';
  return new;
end $$;

create trigger training_sessions_close_requests
  after update of status on public.training_sessions
  for each row when (new.status = 'cancelled' and old.status <> 'cancelled')
  execute function private.close_requests_of_cancelled_session();

-- =============================================================================
-- Who is asking? Helpers for the security rules
-- =============================================================================
create function private.current_trainer_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select t.id from public.trainers t where t.user_id = auth.uid();
$$;

-- Client cards (any trainer) that belong to the current login.
create function private.current_client_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.clients c where c.user_id = auth.uid();
$$;

-- Trainers the current login is an active client of.
create function private.current_client_trainer_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select c.trainer_id from public.clients c
   where c.user_id = auth.uid() and c.status = 'active';
$$;

grant execute on function private.current_trainer_id() to authenticated;
grant execute on function private.current_client_ids() to authenticated;
grant execute on function private.current_client_trainer_ids() to authenticated;

-- =============================================================================
-- Row Level Security: who can see and change which rows
-- =============================================================================
alter table public.profiles           enable row level security;
alter table public.trainers           enable row level security;
alter table public.clients            enable row level security;
alter table public.client_notes       enable row level security;
alter table public.training_types     enable row level security;
alter table public.availability_rules enable row level security;
alter table public.blocked_periods    enable row level security;
alter table public.training_sessions  enable row level security;
alter table public.booking_requests   enable row level security;

-- profiles: only your own
create policy profiles_own_select on public.profiles for select to authenticated
  using (user_id = (select auth.uid()));
create policy profiles_own_update on public.profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- trainers: the owner manages it; their clients can read it (name, booking rules)
create policy trainers_owner_all on public.trainers for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy trainers_client_select on public.trainers for select to authenticated
  using (id in (select private.current_client_trainer_ids()));

-- clients: the trainer manages their cards; a client reads only their own card
create policy clients_trainer_all on public.clients for all to authenticated
  using (trainer_id = (select private.current_trainer_id()))
  with check (trainer_id = (select private.current_trainer_id()));
create policy clients_self_select on public.clients for select to authenticated
  using (user_id = (select auth.uid()));

-- client_notes: trainer only
create policy client_notes_trainer_all on public.client_notes for all to authenticated
  using (trainer_id = (select private.current_trainer_id()))
  with check (trainer_id = (select private.current_trainer_id()));

-- training_types: trainer manages; their clients read active ones
create policy training_types_trainer_all on public.training_types for all to authenticated
  using (trainer_id = (select private.current_trainer_id()))
  with check (trainer_id = (select private.current_trainer_id()));
create policy training_types_client_select on public.training_types for select to authenticated
  using (is_active and trainer_id in (select private.current_client_trainer_ids()));

-- availability_rules and blocked_periods: trainer only.
-- Clients see free slots through get_available_slots(), which never reveals
-- why a time is unavailable.
create policy availability_rules_trainer_all on public.availability_rules for all to authenticated
  using (trainer_id = (select private.current_trainer_id()))
  with check (trainer_id = (select private.current_trainer_id()));
create policy blocked_periods_trainer_all on public.blocked_periods for all to authenticated
  using (trainer_id = (select private.current_trainer_id()))
  with check (trainer_id = (select private.current_trainer_id()));

-- training_sessions: trainer reads, creates and edits (no deleting);
-- a client reads only their own sessions
create policy training_sessions_trainer_select on public.training_sessions for select to authenticated
  using (trainer_id = (select private.current_trainer_id()));
create policy training_sessions_trainer_insert on public.training_sessions for insert to authenticated
  with check (trainer_id = (select private.current_trainer_id()));
create policy training_sessions_trainer_update on public.training_sessions for update to authenticated
  using (trainer_id = (select private.current_trainer_id()))
  with check (trainer_id = (select private.current_trainer_id()));
create policy training_sessions_client_select on public.training_sessions for select to authenticated
  using (client_id in (select private.current_client_ids()));

-- booking_requests: read-only for both sides; changes go through functions
create policy booking_requests_trainer_select on public.booking_requests for select to authenticated
  using (trainer_id = (select private.current_trainer_id()));
create policy booking_requests_client_select on public.booking_requests for select to authenticated
  using (client_id in (select private.current_client_ids()));

-- Table privileges (auto-grant is off, so everything is explicit).
-- Logged-out visitors (anon) get nothing.
-- Where only some columns may be written, the grant lists them; system
-- columns (ids, account links, invite hashes, timestamps) stay protected.
grant select                         on public.profiles           to authenticated;
grant update (full_name, locale)     on public.profiles           to authenticated;
grant select                         on public.trainers           to authenticated;
grant insert (user_id, display_name, business_name, phone, timezone, default_locale, currency,
              booking_mode, default_session_minutes, buffer_minutes, slot_interval_minutes,
              min_booking_notice_minutes, max_booking_horizon_days, request_hold_hours)
                                     on public.trainers           to authenticated;
grant update (display_name, business_name, phone, timezone, default_locale, currency,
              booking_mode, default_session_minutes, buffer_minutes, slot_interval_minutes,
              min_booking_notice_minutes, max_booking_horizon_days, request_hold_hours)
                                     on public.trainers           to authenticated;
grant select, delete                 on public.clients            to authenticated;
grant insert (trainer_id, full_name, email, phone, preferred_locale, status, deactivated_at)
                                     on public.clients            to authenticated;
grant update (full_name, email, phone, preferred_locale, status, deactivated_at)
                                     on public.clients            to authenticated;
grant select, insert, update, delete on public.client_notes       to authenticated;
grant select, insert, update, delete on public.training_types     to authenticated;
grant select, insert, update, delete on public.availability_rules to authenticated;
grant select, insert, update, delete on public.blocked_periods    to authenticated;
grant select                         on public.training_sessions  to authenticated;
grant insert (trainer_id, client_id, training_type_id, starts_at, ends_at, status,
              location, notes, cancelled_by, cancellation_reason)
                                     on public.training_sessions  to authenticated;
grant update (client_id, training_type_id, starts_at, ends_at, status,
              location, notes, cancelled_by, cancellation_reason)
                                     on public.training_sessions  to authenticated;
grant select                         on public.booking_requests   to authenticated;
grant all on all tables in schema public to service_role;

-- =============================================================================
-- Free slots
-- =============================================================================

-- Internal: free slots of a trainer between two local dates (inclusive).
-- p_ignore_session_id lets a client move a session to a time that overlaps
-- the session itself (e.g. 30 minutes later).
create function private.available_slots(
  p_trainer_id        uuid,
  p_from              date,
  p_to                date,
  p_duration_minutes  int,
  p_ignore_session_id uuid default null
) returns table (starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with t as (
    select * from public.trainers where id = p_trainer_id
  ),
  days as (
    select d::date as day
      from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d
  ),
  windows as (
    select ((days.day + r.start_time) at time zone t.timezone) as w_start,
           ((days.day + r.end_time)   at time zone t.timezone) as w_end
      from days
      cross join t
      join public.availability_rules r
        on r.trainer_id = t.id
       and r.weekday = extract(isodow from days.day)
       and (r.valid_from is null or days.day >= r.valid_from)
       and (r.valid_to   is null or days.day <= r.valid_to)
  ),
  candidates as (
    select distinct gs as s, gs + make_interval(mins => p_duration_minutes) as e
      from windows w
      cross join t
      cross join lateral generate_series(
        w.w_start,
        w.w_end - make_interval(mins => p_duration_minutes),
        make_interval(mins => t.slot_interval_minutes)
      ) gs
  )
  select c.s, c.e
    from candidates c
    cross join t
   where c.s >= now() + make_interval(mins => t.min_booking_notice_minutes)
     and c.s <= now() + make_interval(days => t.max_booking_horizon_days)
     and not exists (
       select 1 from public.blocked_periods b
        where b.trainer_id = t.id
          and b.period && tstzrange(c.s, c.e, '[)'))
     and not exists (
       select 1 from public.training_sessions s
        where s.trainer_id = t.id
          and s.status <> 'cancelled'
          and s.id is distinct from p_ignore_session_id
          and tstzrange(s.starts_at - make_interval(mins => t.buffer_minutes),
                        s.ends_at   + make_interval(mins => t.buffer_minutes), '[)')
              && tstzrange(c.s, c.e, '[)'))
     and not exists (
       select 1 from public.booking_requests br
        where br.trainer_id = t.id
          and br.status = 'pending'
          and br.expires_at > now()
          and br.requested_range && tstzrange(c.s, c.e, '[)'))
   order by c.s;
$$;

create function private.session_minutes(p_trainer_id uuid, p_training_type_id uuid)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select tt.duration_minutes from public.training_types tt
      where tt.id = p_training_type_id and tt.trainer_id = p_trainer_id and tt.is_active),
    (select t.default_session_minutes from public.trainers t where t.id = p_trainer_id));
$$;

-- Public: free slots, for the trainer or for one of their active clients.
create function public.get_available_slots(
  p_trainer_id         uuid,
  p_from               date,
  p_to                 date,
  p_training_type_id   uuid default null,
  p_reschedule_session uuid default null
) returns table (starts_at timestamptz, ends_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_trainer_id is distinct from private.current_trainer_id()
     and p_trainer_id not in (select private.current_client_trainer_ids()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_to < p_from or p_to - p_from > 62 then
    raise exception 'Date range must be 0 to 62 days' using errcode = '22023';
  end if;
  if p_training_type_id is not null and not exists (
    select 1 from public.training_types
     where id = p_training_type_id and trainer_id = p_trainer_id and is_active) then
    raise exception 'Unknown training type' using errcode = '22023';
  end if;
  -- Only your own session can be ignored when looking for a new time.
  if p_reschedule_session is not null and not exists (
    select 1 from public.training_sessions s
     where s.id = p_reschedule_session and s.trainer_id = p_trainer_id
       and (s.client_id in (select private.current_client_ids())
            or s.trainer_id = private.current_trainer_id())) then
    raise exception 'Unknown session' using errcode = '22023';
  end if;

  return query
    select a.starts_at, a.ends_at
      from private.available_slots(
             p_trainer_id, p_from, p_to,
             private.session_minutes(p_trainer_id, p_training_type_id),
             p_reschedule_session) a;
end $$;

-- Internal: is this exact slot bookable right now?
create function private.is_slot_bookable(
  p_trainer_id uuid, p_starts_at timestamptz, p_minutes int, p_ignore_session_id uuid default null
) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.trainers t,
           lateral private.available_slots(
             t.id,
             (p_starts_at at time zone t.timezone)::date,
             (p_starts_at at time zone t.timezone)::date,
             p_minutes, p_ignore_session_id) a
     where t.id = p_trainer_id and a.starts_at = p_starts_at);
$$;

-- =============================================================================
-- Client actions
-- =============================================================================

-- Trainer: create (or replace) an invite link token for a client card.
-- Only a hash is stored; the returned token goes into the invite link.
create function public.create_client_invite(p_client_id uuid, p_valid_days int default 14)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  update public.clients
     set invite_token_hash = sha256(convert_to(v_token, 'UTF8')),
         invite_expires_at = now() + make_interval(days => greatest(1, least(p_valid_days, 60)))
   where id = p_client_id
     and trainer_id = private.current_trainer_id()
     and user_id is null;
  if not found then
    raise exception 'Client not found or already linked to an account' using errcode = '22023';
  end if;
  return v_token;
end $$;

-- Client: accept an invite after signing up / logging in.
create function public.accept_client_invite(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_client public.clients;
begin
  if auth.uid() is null then
    raise exception 'Login required' using errcode = '42501';
  end if;

  select * into v_client from public.clients
   where invite_token_hash = sha256(convert_to(p_token, 'UTF8'))
   for update;

  if not found or v_client.invite_expires_at < now() or v_client.user_id is not null then
    raise exception 'Invite link is invalid or expired' using errcode = '22023';
  end if;
  if exists (select 1 from public.clients
              where trainer_id = v_client.trainer_id and user_id = auth.uid()) then
    raise exception 'You are already a client of this trainer' using errcode = '23505';
  end if;

  update public.clients
     set user_id = auth.uid(), joined_at = now(),
         invite_token_hash = null, invite_expires_at = null
   where id = v_client.id;
  return v_client.id;
end $$;

-- Client: book a slot. Automatic mode creates the session straight away;
-- manual mode creates a pending request that holds the slot.
-- Returns: {"type": "session" | "request", "id": "<uuid>"}
create function public.request_booking(
  p_trainer_id       uuid,
  p_starts_at        timestamptz,
  p_training_type_id uuid default null,
  p_note             text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_trainer  public.trainers;
  v_client   uuid;
  v_minutes  int;
  v_id       uuid;
begin
  select c.id into v_client from public.clients c
   where c.trainer_id = p_trainer_id and c.user_id = auth.uid() and c.status = 'active';
  if v_client is null then
    raise exception 'You are not an active client of this trainer' using errcode = '42501';
  end if;
  if p_training_type_id is not null and not exists (
    select 1 from public.training_types
     where id = p_training_type_id and trainer_id = p_trainer_id and is_active) then
    raise exception 'Unknown training type' using errcode = '22023';
  end if;
  select * into v_trainer from public.trainers where id = p_trainer_id;
  v_minutes := private.session_minutes(p_trainer_id, p_training_type_id);

  perform private.lock_trainer_calendar(p_trainer_id);
  perform private.expire_stale_requests(p_trainer_id);

  if not private.is_slot_bookable(p_trainer_id, p_starts_at, v_minutes) then
    raise exception 'This time is not available' using errcode = '23P01', hint = 'slot_unavailable';
  end if;

  if v_trainer.booking_mode = 'automatic' then
    insert into public.training_sessions
      (trainer_id, client_id, training_type_id, starts_at, ends_at, origin, notes)
    values
      (p_trainer_id, v_client, p_training_type_id, p_starts_at,
       p_starts_at + make_interval(mins => v_minutes), 'client_auto_booking', p_note)
    returning id into v_id;
    return jsonb_build_object('type', 'session', 'id', v_id);
  end if;

  insert into public.booking_requests
    (trainer_id, client_id, kind, training_type_id, requested_starts_at, requested_ends_at,
     expires_at, client_note)
  values
    (p_trainer_id, v_client, 'new', p_training_type_id, p_starts_at,
     p_starts_at + make_interval(mins => v_minutes),
     least(now() + make_interval(hours => v_trainer.request_hold_hours), p_starts_at),
     p_note)
  returning id into v_id;
  return jsonb_build_object('type', 'request', 'id', v_id);
end $$;

-- Client: ask to move one of their confirmed sessions. Always needs approval.
create function public.request_session_change(
  p_session_id    uuid,
  p_new_starts_at timestamptz,
  p_note          text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_session  public.training_sessions;
  v_trainer  public.trainers;
  v_minutes  int;
  v_id       uuid;
begin
  select s.* into v_session from public.training_sessions s
    join public.clients c on c.id = s.client_id
   where s.id = p_session_id and c.user_id = auth.uid() and c.status = 'active';
  if not found then
    raise exception 'Session not found' using errcode = '42501';
  end if;
  if v_session.status <> 'confirmed' or v_session.starts_at <= now() then
    raise exception 'Only upcoming confirmed sessions can be moved' using errcode = '22023';
  end if;

  select * into v_trainer from public.trainers where id = v_session.trainer_id;
  v_minutes := extract(epoch from (v_session.ends_at - v_session.starts_at))::int / 60;

  perform private.lock_trainer_calendar(v_session.trainer_id);
  perform private.expire_stale_requests(v_session.trainer_id);

  if exists (select 1 from public.booking_requests
              where session_id = p_session_id and status = 'pending') then
    raise exception 'This session already has a pending change request' using errcode = '23505';
  end if;
  if not private.is_slot_bookable(v_session.trainer_id, p_new_starts_at, v_minutes, p_session_id) then
    raise exception 'This time is not available' using errcode = '23P01', hint = 'slot_unavailable';
  end if;

  insert into public.booking_requests
    (trainer_id, client_id, kind, session_id, training_type_id,
     requested_starts_at, requested_ends_at, original_starts_at, original_ends_at,
     expires_at, client_note)
  values
    (v_session.trainer_id, v_session.client_id, 'change', p_session_id, v_session.training_type_id,
     p_new_starts_at, p_new_starts_at + make_interval(mins => v_minutes),
     v_session.starts_at, v_session.ends_at,
     least(now() + make_interval(hours => v_trainer.request_hold_hours), p_new_starts_at, v_session.starts_at),
     p_note)
  returning id into v_id;
  return v_id;
end $$;

-- Client: withdraw their own pending request.
create function public.withdraw_booking_request(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.booking_requests
     set status = 'withdrawn', decided_at = now(), decided_by = auth.uid()
   where id = p_request_id
     and status = 'pending'
     and client_id in (select private.current_client_ids());
  if not found then
    raise exception 'No pending request found' using errcode = '22023';
  end if;
end $$;

-- =============================================================================
-- Trainer decisions
-- =============================================================================

-- Approve: a new request becomes a confirmed session; a change request moves
-- the existing session. Both happen in one transaction.
create function public.approve_booking_request(p_request_id uuid, p_note text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_req     public.booking_requests;
  v_session uuid;
begin
  -- Calendar lock first (same order as the booking functions), then the row.
  perform private.lock_trainer_calendar(private.current_trainer_id());
  select * into v_req from public.booking_requests
   where id = p_request_id and trainer_id = private.current_trainer_id()
   for update;
  if not found then
    raise exception 'Request not found' using errcode = '42501';
  end if;

  if v_req.status <> 'pending' or v_req.expires_at <= now() then
    raise exception 'Request is no longer pending' using errcode = '22023';
  end if;

  -- Release the hold first, then place the session in that time.
  update public.booking_requests
     set status = 'approved', decided_at = now(), decided_by = auth.uid(), trainer_note = p_note
   where id = p_request_id;

  if v_req.kind = 'new' then
    insert into public.training_sessions
      (trainer_id, client_id, training_type_id, starts_at, ends_at, origin, notes)
    values
      (v_req.trainer_id, v_req.client_id, v_req.training_type_id,
       v_req.requested_starts_at, v_req.requested_ends_at, 'request_approval', v_req.client_note)
    returning id into v_session;
  else
    update public.training_sessions
       set starts_at = v_req.requested_starts_at, ends_at = v_req.requested_ends_at
     where id = v_req.session_id and status = 'confirmed'
    returning id into v_session;
    if v_session is null then
      raise exception 'The session can no longer be moved' using errcode = '22023';
    end if;
  end if;

  update public.booking_requests set resulting_session_id = v_session where id = p_request_id;
  return v_session;
end $$;

create function public.reject_booking_request(p_request_id uuid, p_note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.booking_requests
     set status = 'rejected', decided_at = now(), decided_by = auth.uid(), trainer_note = p_note
   where id = p_request_id
     and status = 'pending'
     and trainer_id = private.current_trainer_id();
  if not found then
    raise exception 'No pending request found' using errcode = '22023';
  end if;
end $$;

-- Trainer: tidy up expired requests (also done automatically before every booking).
create function public.expire_my_stale_requests() returns void
language plpgsql security definer set search_path = '' as $$
declare v_trainer uuid := private.current_trainer_id();
begin
  if v_trainer is not null then
    perform private.expire_stale_requests(v_trainer);
  end if;
end $$;

-- =============================================================================
-- Function privileges: nothing is callable by default, then grant what the
-- app needs to logged-in users. Each function checks who is calling.
-- =============================================================================
revoke execute on all functions in schema public  from public, anon;
revoke execute on all functions in schema private from public, anon;

grant execute on function private.current_trainer_id()           to authenticated;
grant execute on function private.current_client_ids()           to authenticated;
grant execute on function private.current_client_trainer_ids()   to authenticated;

grant execute on function public.get_available_slots(uuid, date, date, uuid, uuid)          to authenticated;
grant execute on function public.create_client_invite(uuid, int)                            to authenticated;
grant execute on function public.accept_client_invite(text)                                 to authenticated;
grant execute on function public.request_booking(uuid, timestamptz, uuid, text)             to authenticated;
grant execute on function public.request_session_change(uuid, timestamptz, text)            to authenticated;
grant execute on function public.withdraw_booking_request(uuid)                             to authenticated;
grant execute on function public.approve_booking_request(uuid, text)                        to authenticated;
grant execute on function public.reject_booking_request(uuid, text)                         to authenticated;
grant execute on function public.expire_my_stale_requests()                                 to authenticated;
