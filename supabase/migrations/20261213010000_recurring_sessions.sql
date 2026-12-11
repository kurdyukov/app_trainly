-- =============================================================================
-- Trainly: permanent (recurring) sessions and calendar subscription links
--
-- Adds
--   session_series             a permanent slot: client + weekday + local start
--                              time + length, every 1-4 weeks, from a start date
--                              until stopped (or an end date).
--   session_series_exceptions  dates of a series that could not be scheduled
--                              (conflict) or that the trainer skipped.
--   training_sessions.series_id / series_date / series_detached
--                              which series made a session, the date it was
--                              planned for, and whether it was changed on its
--                              own (then series changes leave it alone).
--   calendar_feeds             private subscription links (iCal) for Google,
--                              Apple and Outlook calendars, for the trainer and
--                              for a client.
--
-- How it works
--   * A series creates ordinary training_sessions rows for a rolling window:
--     8 weeks ahead, and at least the client booking horizon, so clients can
--     never book over a permanent slot. The window is topped up daily (pg_cron,
--     when available) and whenever the trainer or a client opens the app.
--   * Because the sessions are ordinary rows, the overlap rule, free slots,
--     move requests, membership deductions and charges work unchanged.
--   * A date that overlaps time off, another session or a pending request is
--     not booked; it is recorded as a conflict the trainer resolves (try again,
--     skip, or pick another time). Conflicts are retried at each top-up.
--   * unique (series_id, series_date): a date that already had its session
--     (moved, cancelled, done) is never created again.
--   * A one-off session of the same client at exactly the slot's time is
--     taken into the series instead of booking a second one.
--   * "This and following" ends the series the day before and starts a new
--     series. Untouched future sessions (confirmed, not changed on their own)
--     move to the new time in place, so their ids, notes and requests stay.
--     Sessions changed by hand are kept as they are, and the new series skips
--     their dates.
--   * Nothing changes in the membership ledger: booking never deducts.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- session_series
-- -----------------------------------------------------------------------------
create table public.session_series (
  id                  uuid primary key default gen_random_uuid(),
  trainer_id          uuid not null references public.trainers (id) on delete cascade,
  client_id           uuid not null,
  training_type_id    uuid,
  weekday             smallint not null check (weekday between 1 and 7),   -- ISO: 1 = Monday
  start_time          time not null,                                       -- local, trainer timezone
  duration_minutes    int not null check (duration_minutes between 10 and 480),
  interval_weeks      smallint not null default 1 check (interval_weeks between 1 and 4),
  starts_on           date not null,                                       -- first occurrence
  ends_on             date,                                                -- last possible date; empty = until stopped
  location            text check (length(location) <= 200),
  notes               text check (length(notes) <= 5000),                  -- copied to each session (client sees it)
  generated_until     date,                                                -- sessions exist up to this date
  ended_at            timestamptz,                                         -- the trainer stopped it
  previous_series_id  uuid,                                                -- continued from ("this and following")
  created_by          uuid references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (trainer_id, id),
  foreign key (trainer_id, client_id)          references public.clients (trainer_id, id) on delete cascade,
  foreign key (trainer_id, training_type_id)   references public.training_types (trainer_id, id),
  foreign key (trainer_id, previous_series_id) references public.session_series (trainer_id, id),
  check (extract(isodow from starts_on) = weekday),
  -- ends_on = starts_on - 1 means the series was replaced before its first date.
  check (ends_on is null or ends_on >= starts_on - 1)
);
create index session_series_client_idx  on public.session_series (client_id);
create index session_series_trainer_idx on public.session_series (trainer_id, generated_until);
comment on table public.session_series is
  'Permanent slot of a client (weekday + local time). Creates real training_sessions for a rolling window. Changed only through functions.';

create trigger session_series_updated_at before update on public.session_series
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- session_series_exceptions: dates not booked (conflict) or skipped on purpose
-- -----------------------------------------------------------------------------
create table public.session_series_exceptions (
  series_id    uuid not null,
  series_date  date not null,
  trainer_id   uuid not null,
  kind         text not null check (kind in ('conflict', 'skipped')),
  reason       text check (reason in ('time_off', 'overlap', 'kept')),
  created_at   timestamptz not null default now(),
  primary key (series_id, series_date),
  foreign key (trainer_id, series_id) references public.session_series (trainer_id, id) on delete cascade
);
create index session_series_exceptions_trainer_idx on public.session_series_exceptions (trainer_id, kind, series_date);
comment on table public.session_series_exceptions is
  'conflict: the date overlapped time off or another booking and is waiting for the trainer. skipped: never book this date.';

-- -----------------------------------------------------------------------------
-- Link sessions to their series
-- -----------------------------------------------------------------------------
alter table public.training_sessions
  add column series_id        uuid,
  add column series_date      date,
  add column series_detached  boolean not null default false,
  add constraint training_sessions_series_fkey
    foreign key (trainer_id, series_id) references public.session_series (trainer_id, id),
  add constraint training_sessions_series_pair check ((series_id is null) = (series_date is null)),
  add constraint training_sessions_series_date_uq unique (series_id, series_date);
comment on column public.training_sessions.series_id is 'The permanent slot that created this session; empty for one-off sessions.';
comment on column public.training_sessions.series_date is 'The date the series planned it for (stays the same when the session is moved).';
comment on column public.training_sessions.series_detached is 'Changed on its own (time, length, place). Changes to the series leave it alone.';

-- A series session changed by itself (by the trainer, or by an approved move
-- request) is detached, so later changes to the series do not overwrite it.
-- The series functions set trainly.series_op while they work.
create function private.detach_series_session() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.series_id is not null
     and coalesce(current_setting('trainly.series_op', true), '') <> 'on'
     and (new.starts_at, new.ends_at, new.location, new.training_type_id)
         is distinct from (old.starts_at, old.ends_at, old.location, old.training_type_id) then
    new.series_detached := true;
  end if;
  return new;
end $$;

create trigger training_sessions_detach_series
  before update of starts_at, ends_at, location, training_type_id on public.training_sessions
  for each row execute function private.detach_series_session();

-- -----------------------------------------------------------------------------
-- Security
-- -----------------------------------------------------------------------------
alter table public.session_series            enable row level security;
alter table public.session_series_exceptions enable row level security;

create policy session_series_trainer_select on public.session_series for select to authenticated
  using (trainer_id = (select private.current_trainer_id()));
create policy session_series_client_select on public.session_series for select to authenticated
  using (client_id in (select private.current_client_ids()));
create policy session_series_exceptions_trainer_select on public.session_series_exceptions for select to authenticated
  using (trainer_id = (select private.current_trainer_id()));

grant select on public.session_series, public.session_series_exceptions to authenticated;
grant all    on public.session_series, public.session_series_exceptions to service_role;

-- =============================================================================
-- Generation
-- =============================================================================

-- How far ahead sessions exist: 8 weeks, and at least the client booking horizon.
create function private.series_horizon_days(p_trainer public.trainers) returns int
language sql immutable set search_path = '' as $$
  select greatest(56, p_trainer.max_booking_horizon_days + 1);
$$;

-- First date of the series on or after p_day.
create function private.series_first_on_or_after(p_series public.session_series, p_day date) returns date
language sql immutable set search_path = '' as $$
  select case
    when p_day <= p_series.starts_on then p_series.starts_on
    else p_series.starts_on
         + (ceil((p_day - p_series.starts_on)::numeric / (7 * p_series.interval_weeks))::int
            * 7 * p_series.interval_weeks)
  end;
$$;

create function private.is_time_off(p_trainer_id uuid, p_starts_at timestamptz, p_ends_at timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.blocked_periods b
     where b.trainer_id = p_trainer_id
       and b.period && tstzrange(p_starts_at, p_ends_at, '[)'));
$$;

create function private.record_series_conflict(p_series public.session_series, p_day date, p_reason text) returns void
language sql security definer set search_path = '' as $$
  insert into public.session_series_exceptions (series_id, series_date, trainer_id, kind, reason)
  values (p_series.id, p_day, p_series.trainer_id, 'conflict', p_reason)
  on conflict (series_id, series_date) do update
    set reason = excluded.reason
    where public.session_series_exceptions.kind = 'conflict';
$$;

-- Books one date of a series. Returns created, adopted, conflict or exists.
-- The caller holds the trainer calendar lock.
create function private.place_series_occurrence(p_series public.session_series, p_day date, p_tz text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_start  timestamptz := (p_day + p_series.start_time) at time zone p_tz;
  v_end    timestamptz := v_start + make_interval(mins => p_series.duration_minutes);
  v_adopt  uuid;
begin
  if exists (select 1 from public.training_sessions
              where series_id = p_series.id and series_date = p_day)
     or exists (select 1 from public.session_series_exceptions
                 where series_id = p_series.id and series_date = p_day and kind = 'skipped') then
    return 'exists';
  end if;

  -- A one-off session of this client at exactly this time joins the series.
  select s.id into v_adopt from public.training_sessions s
   where s.trainer_id = p_series.trainer_id and s.client_id = p_series.client_id
     and s.series_id is null and s.status <> 'cancelled' and s.starts_at = v_start
   limit 1;
  if v_adopt is not null then
    update public.training_sessions set series_id = p_series.id, series_date = p_day where id = v_adopt;
    delete from public.session_series_exceptions where series_id = p_series.id and series_date = p_day;
    return 'adopted';
  end if;

  if private.is_time_off(p_series.trainer_id, v_start, v_end) then
    perform private.record_series_conflict(p_series, p_day, 'time_off');
    return 'conflict';
  end if;

  begin
    insert into public.training_sessions
      (trainer_id, client_id, training_type_id, starts_at, ends_at, origin, location, notes, series_id, series_date)
    values
      (p_series.trainer_id, p_series.client_id, p_series.training_type_id, v_start, v_end, 'trainer',
       p_series.location, p_series.notes, p_series.id, p_day);
  exception when exclusion_violation then
    -- Another session or a pending request holds the time.
    perform private.record_series_conflict(p_series, p_day, 'overlap');
    return 'conflict';
  end;
  delete from public.session_series_exceptions where series_id = p_series.id and series_date = p_day;
  return 'created';
end $$;

-- Fills a series up to the window. Returns {"created": n, "conflicts": n}.
create function private.generate_series(p_series_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_ser       public.session_series;
  v_tr        public.trainers;
  v_today     date;
  v_until     date;
  v_day       date;
  v_res       text;
  v_created   int := 0;
  v_conflicts int := 0;
begin
  select * into v_ser from public.session_series where id = p_series_id;
  if not found then
    return jsonb_build_object('created', 0, 'conflicts', 0);
  end if;
  select * into v_tr from public.trainers where id = v_ser.trainer_id;

  perform private.lock_trainer_calendar(v_ser.trainer_id);
  perform private.expire_stale_requests(v_ser.trainer_id);
  select * into v_ser from public.session_series where id = p_series_id for update;

  v_today := (now() at time zone v_tr.timezone)::date;
  v_until := v_today + private.series_horizon_days(v_tr);
  if v_ser.ends_on is not null then
    v_until := least(v_until, v_ser.ends_on);
  end if;

  -- Inactive clients get no new sessions.
  if exists (select 1 from public.clients where id = v_ser.client_id and status = 'active') then
    v_day := private.series_first_on_or_after(v_ser, v_today);
    while v_day <= v_until loop
      if (v_day + v_ser.start_time) at time zone v_tr.timezone > now() then
        v_res := private.place_series_occurrence(v_ser, v_day, v_tr.timezone);
        if v_res in ('created', 'adopted') then
          v_created := v_created + 1;
        elsif v_res = 'conflict' then
          v_conflicts := v_conflicts + 1;
        end if;
      end if;
      v_day := v_day + 7 * v_ser.interval_weeks;
    end loop;
  end if;

  update public.session_series set generated_until = v_until where id = v_ser.id;
  return jsonb_build_object('created', v_created, 'conflicts', v_conflicts);
end $$;

-- Tops up every series of a trainer whose window is behind.
create function private.top_up_series(p_trainer_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_tr    public.trainers;
  v_today date;
  r       record;
begin
  select * into v_tr from public.trainers where id = p_trainer_id;
  if not found then
    return;
  end if;
  v_today := (now() at time zone v_tr.timezone)::date;
  perform set_config('trainly.series_op', 'on', true);
  for r in
    select s.id from public.session_series s
      join public.clients c on c.id = s.client_id
     where s.trainer_id = p_trainer_id
       and c.status = 'active'
       and (s.ends_on is null or s.ends_on >= v_today)
       and (s.generated_until is null
            or s.generated_until < least(coalesce(s.ends_on, 'infinity'::date),
                                         v_today + private.series_horizon_days(v_tr)))
     order by s.created_at
  loop
    perform private.generate_series(r.id);
  end loop;
  perform set_config('trainly.series_op', 'off', true);
end $$;

-- Daily job: every trainer.
create function private.top_up_all_series() returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select distinct trainer_id from public.session_series where ended_at is null loop
    perform private.top_up_series(r.trainer_id);
  end loop;
end $$;

-- The trainer, or one of their active clients (before booking), asks for the
-- window to be filled. Cheap when nothing is behind.
create function public.top_up_series(p_trainer_id uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_trainer uuid := coalesce(p_trainer_id, private.current_trainer_id());
begin
  if v_trainer is null then
    return;
  end if;
  if v_trainer is distinct from private.current_trainer_id()
     and v_trainer not in (select private.current_client_trainer_ids()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  perform private.top_up_series(v_trainer);
end $$;

-- =============================================================================
-- Trainer functions
-- =============================================================================

create function private.my_series_for_update(p_series_id uuid) returns public.session_series
language plpgsql security definer set search_path = '' as $$
declare v_ser public.session_series;
begin
  perform private.lock_trainer_calendar(private.current_trainer_id());
  select * into v_ser from public.session_series
   where id = p_series_id and trainer_id = private.current_trainer_id()
   for update;
  if not found then
    raise exception 'Permanent session not found' using errcode = '42501';
  end if;
  return v_ser;
end $$;

-- Create a permanent slot. The weekday is the weekday of p_starts_on.
-- Returns {"id", "created", "conflicts"}.
create function public.create_series(
  p_client_id       uuid,
  p_starts_on       date,
  p_start_time      time,
  p_minutes         int,
  p_interval_weeks  int  default 1,
  p_ends_on         date default null,
  p_location        text default null,
  p_notes           text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_trainer uuid := private.current_trainer_id();
  v_id      uuid;
  v_res     jsonb;
begin
  if not exists (select 1 from public.clients
                  where id = p_client_id and trainer_id = v_trainer and status = 'active') then
    raise exception 'Client not found' using errcode = '42501';
  end if;
  if p_minutes is null or p_minutes < 10 or p_minutes > 480 then
    raise exception 'Length must be 10 to 480 minutes' using errcode = '22023';
  end if;
  if coalesce(p_interval_weeks, 1) not between 1 and 4 then
    raise exception 'Repeat every 1 to 4 weeks' using errcode = '22023';
  end if;
  if p_ends_on is not null and p_ends_on < p_starts_on then
    raise exception 'The end date must not be before the start date' using errcode = '22023';
  end if;

  insert into public.session_series
    (trainer_id, client_id, weekday, start_time, duration_minutes, interval_weeks,
     starts_on, ends_on, location, notes, created_by)
  values
    (v_trainer, p_client_id, extract(isodow from p_starts_on), p_start_time, p_minutes, coalesce(p_interval_weeks, 1),
     p_starts_on, p_ends_on, nullif(trim(p_location), ''), nullif(trim(p_notes), ''), auth.uid())
  returning id into v_id;

  perform set_config('trainly.series_op', 'on', true);
  v_res := private.generate_series(v_id);
  perform set_config('trainly.series_op', 'off', true);
  return v_res || jsonb_build_object('id', v_id);
end $$;

-- "This and following": from the series date p_from (or the first date after
-- it), the slot moves by p_shift_days (-6..6) to p_start_time, with a new
-- length, place and note. The old series ends the day before; a new series
-- continues it. Untouched future sessions move in place; sessions changed by
-- hand stay as they are. Returns {"id" (new series), "moved", "created", "conflicts"}.
create function public.change_series(
  p_series_id   uuid,
  p_from        date,
  p_shift_days  int,
  p_start_time  time,
  p_minutes     int,
  p_location    text default null,
  p_notes       text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_old     public.session_series := private.my_series_for_update(p_series_id);
  v_tz      text := (select timezone from public.trainers where id = v_old.trainer_id);
  v_from    date;
  v_new     public.session_series;
  v_moved   int := 0;
  v_day     date;
  v_start   timestamptz;
  v_end     timestamptz;
  v_res     jsonb;
  r         record;
begin
  if p_shift_days is null or p_shift_days not between -6 and 6 then
    raise exception 'Pick a day in the same week' using errcode = '22023';
  end if;
  if p_minutes is null or p_minutes < 10 or p_minutes > 480 then
    raise exception 'Length must be 10 to 480 minutes' using errcode = '22023';
  end if;
  v_from := private.series_first_on_or_after(v_old, coalesce(p_from, v_old.starts_on));
  if v_old.ends_on is not null and v_from > v_old.ends_on then
    raise exception 'This permanent session has already ended' using errcode = '22023';
  end if;

  perform set_config('trainly.series_op', 'on', true);

  -- The new series continues from the first changed date.
  insert into public.session_series
    (trainer_id, client_id, training_type_id, weekday, start_time, duration_minutes, interval_weeks,
     starts_on, ends_on, location, notes, previous_series_id, created_by, generated_until)
  values
    (v_old.trainer_id, v_old.client_id, v_old.training_type_id,
     extract(isodow from v_from + p_shift_days), p_start_time, p_minutes, v_old.interval_weeks,
     v_from + p_shift_days,
     case when v_old.ends_on is null then null else greatest(v_old.ends_on + p_shift_days, v_from + p_shift_days) end,
     nullif(trim(p_location), ''), nullif(trim(p_notes), ''), v_old.id, auth.uid(), null)
  returning * into v_new;

  update public.session_series
     set ends_on = v_from - 1,
         generated_until = least(generated_until, v_from - 1)
   where id = v_old.id;

  -- Move untouched future sessions. Order so that a session never lands on
  -- one that has not moved yet.
  for r in
    select s.* from public.training_sessions s
     where s.series_id = v_old.id and s.series_date >= v_from
       and s.status = 'confirmed' and not s.series_detached
       and ((s.series_date + p_shift_days) + p_start_time) at time zone v_tz > now()
     order by case when p_shift_days >= 0 then -(s.series_date - date '2000-01-01')
                   else (s.series_date - date '2000-01-01') end
  loop
    v_day   := r.series_date + p_shift_days;
    v_start := (v_day + p_start_time) at time zone v_tz;
    v_end   := v_start + make_interval(mins => p_minutes);
    if private.is_time_off(v_old.trainer_id, v_start, v_end) then
      update public.training_sessions set status = 'cancelled', cancelled_by = 'trainer' where id = r.id;
      perform private.record_series_conflict(v_new, v_day, 'time_off');
      continue;
    end if;
    begin
      update public.training_sessions
         set starts_at = v_start, ends_at = v_end,
             location = v_new.location,
             notes = case when r.notes is not distinct from v_old.notes then v_new.notes else r.notes end,
             series_id = v_new.id, series_date = v_day
       where id = r.id;
      v_moved := v_moved + 1;
    exception when exclusion_violation then
      update public.training_sessions set status = 'cancelled', cancelled_by = 'trainer' where id = r.id;
      perform private.record_series_conflict(v_new, v_day, 'overlap');
    end;
  end loop;

  -- Dates whose session stays with the old series (changed by hand, done,
  -- cancelled, already past) or that were skipped: the new series skips them.
  insert into public.session_series_exceptions (series_id, series_date, trainer_id, kind, reason)
  select v_new.id, s.series_date + p_shift_days, v_new.trainer_id, 'skipped', 'kept'
    from public.training_sessions s
   where s.series_id = v_old.id and s.series_date >= v_from
  union
  select v_new.id, e.series_date + p_shift_days, v_new.trainer_id, 'skipped', e.reason
    from public.session_series_exceptions e
   where e.series_id = v_old.id and e.series_date >= v_from and e.kind = 'skipped'
  on conflict (series_id, series_date) do nothing;
  delete from public.session_series_exceptions where series_id = v_old.id and series_date >= v_from;

  v_res := private.generate_series(v_new.id);
  perform set_config('trainly.series_op', 'off', true);
  return v_res || jsonb_build_object('id', v_new.id, 'moved', v_moved);
end $$;

-- Stop a series from the date p_from (or the first date after it): untouched
-- future sessions are cancelled by the trainer (never uses a membership
-- session). Sessions changed by hand stay. Returns how many were cancelled.
create function public.end_series(p_series_id uuid, p_from date, p_reason text default null) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_ser   public.session_series := private.my_series_for_update(p_series_id);
  v_from  date := private.series_first_on_or_after(v_ser, coalesce(p_from, v_ser.starts_on));
  v_count int;
begin
  perform set_config('trainly.series_op', 'on', true);
  update public.session_series
     set ends_on = least(coalesce(ends_on, 'infinity'::date), v_from - 1),
         generated_until = least(generated_until, v_from - 1),
         ended_at = now()
   where id = v_ser.id;

  update public.training_sessions
     set status = 'cancelled', cancelled_by = 'trainer', cancellation_reason = nullif(trim(p_reason), '')
   where series_id = v_ser.id and series_date >= v_from
     and status = 'confirmed' and not series_detached and starts_at > now();
  get diagnostics v_count = row_count;

  delete from public.session_series_exceptions where series_id = v_ser.id and series_date >= v_from;
  perform set_config('trainly.series_op', 'off', true);
  return v_count;
end $$;

-- A conflict date: never book it.
create function public.skip_series_date(p_series_id uuid, p_date date) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ser public.session_series := private.my_series_for_update(p_series_id);
begin
  insert into public.session_series_exceptions (series_id, series_date, trainer_id, kind)
  values (v_ser.id, p_date, v_ser.trainer_id, 'skipped')
  on conflict (series_id, series_date) do update set kind = 'skipped', reason = null;
end $$;

-- A conflict date: try the usual time again. Returns created, adopted, conflict or exists.
create function public.retry_series_date(p_series_id uuid, p_date date) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_ser public.session_series := private.my_series_for_update(p_series_id);
  v_res text;
begin
  delete from public.session_series_exceptions where series_id = v_ser.id and series_date = p_date;
  perform private.expire_stale_requests(v_ser.trainer_id);
  perform set_config('trainly.series_op', 'on', true);
  v_res := private.place_series_occurrence(v_ser, p_date, (select timezone from public.trainers where id = v_ser.trainer_id));
  perform set_config('trainly.series_op', 'off', true);
  return v_res;
end $$;

-- A conflict date: book it at another time. The session belongs to the
-- series (for that date) but is detached, as if moved by hand.
create function public.place_series_date(p_series_id uuid, p_date date, p_starts_at timestamptz, p_minutes int)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_ser public.session_series := private.my_series_for_update(p_series_id);
  v_id  uuid;
begin
  if exists (select 1 from public.training_sessions where series_id = v_ser.id and series_date = p_date) then
    raise exception 'This date already has its session' using errcode = '23505';
  end if;
  if p_minutes is null or p_minutes < 10 or p_minutes > 480 then
    raise exception 'Length must be 10 to 480 minutes' using errcode = '22023';
  end if;
  insert into public.training_sessions
    (trainer_id, client_id, training_type_id, starts_at, ends_at, origin, location, notes,
     series_id, series_date, series_detached)
  values
    (v_ser.trainer_id, v_ser.client_id, v_ser.training_type_id, p_starts_at,
     p_starts_at + make_interval(mins => p_minutes), 'trainer', v_ser.location, v_ser.notes,
     v_ser.id, p_date, true)
  returning id into v_id;
  delete from public.session_series_exceptions where series_id = v_ser.id and series_date = p_date;
  return v_id;
end $$;

-- New time off: cancel the confirmed sessions inside it (as cancelled by the
-- trainer, so no membership session is used). Returns how many.
create function public.cancel_sessions_in_time_off(p_blocked_id uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_b     public.blocked_periods;
  v_count int;
begin
  select * into v_b from public.blocked_periods
   where id = p_blocked_id and trainer_id = private.current_trainer_id();
  if not found then
    raise exception 'Time off not found' using errcode = '42501';
  end if;
  update public.training_sessions
     set status = 'cancelled', cancelled_by = 'trainer'
   where trainer_id = v_b.trainer_id
     and status = 'confirmed'
     and starts_at > now()
     and time_range && v_b.period;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- =============================================================================
-- Calendar subscription links (iCal feed for Google, Apple, Outlook)
-- =============================================================================
create table public.calendar_feeds (
  token            text primary key check (length(token) >= 32),
  trainer_id       uuid not null references public.trainers (id) on delete cascade,
  client_id        uuid,                       -- empty = the trainer's own feed
  created_at       timestamptz not null default now(),
  last_fetched_at  timestamptz,
  foreign key (trainer_id, client_id) references public.clients (trainer_id, id) on delete cascade
);
create unique index calendar_feeds_trainer_uq on public.calendar_feeds (trainer_id) where client_id is null;
create unique index calendar_feeds_client_uq  on public.calendar_feeds (client_id)  where client_id is not null;
comment on table public.calendar_feeds is
  'Secret subscription links. Anyone with the link can read that calendar, so a new link replaces the old one.';

alter table public.calendar_feeds enable row level security;
create policy calendar_feeds_trainer_select on public.calendar_feeds for select to authenticated
  using (client_id is null and trainer_id = (select private.current_trainer_id()));
create policy calendar_feeds_client_select on public.calendar_feeds for select to authenticated
  using (client_id in (select private.current_client_ids()));
grant select on public.calendar_feeds to authenticated;
grant all    on public.calendar_feeds to service_role;

-- Create (or replace) the caller's subscription link. Without p_client_id it
-- is the trainer's own feed; with it, the caller's own client card.
create function public.reset_calendar_feed(p_client_id uuid default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_token   text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_trainer uuid;
begin
  if p_client_id is null then
    v_trainer := private.current_trainer_id();
    if v_trainer is null then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
    delete from public.calendar_feeds where trainer_id = v_trainer and client_id is null;
  else
    select c.trainer_id into v_trainer from public.clients c
     where c.id = p_client_id and c.user_id = auth.uid();
    if v_trainer is null then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
    delete from public.calendar_feeds where client_id = p_client_id;
  end if;
  insert into public.calendar_feeds (token, trainer_id, client_id) values (v_token, v_trainer, p_client_id);
  return v_token;
end $$;

-- What the subscription link shows. Called without a login (by Google's or
-- Apple's servers); the secret token is the key. Returns null for an unknown
-- token, otherwise {"kind", "name", "locale", "tz", "events": [...]}.
create function public.calendar_feed(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_feed   public.calendar_feeds;
  v_tr     public.trainers;
  v_locale public.app_locale;
  v_name   text;
  v_events jsonb;
begin
  if p_token is null or length(p_token) < 32 then
    return null;
  end if;
  select * into v_feed from public.calendar_feeds where token = p_token;
  if not found then
    return null;
  end if;
  select * into v_tr from public.trainers where id = v_feed.trainer_id;

  -- Keep permanent sessions generated even if nobody opened the app lately.
  perform private.top_up_series(v_tr.id);
  update public.calendar_feeds set last_fetched_at = now() where token = p_token;

  if v_feed.client_id is null then
    select coalesce(p.locale, v_tr.default_locale) into v_locale
      from public.profiles p where p.user_id = v_tr.user_id;
    v_name := v_tr.display_name;
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', s.id, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'updated_at', s.updated_at,
             'status', s.status, 'title', c.full_name, 'location', s.location, 'notes', s.notes,
             'series', s.series_id is not null)
             order by s.starts_at), '[]'::jsonb)
      into v_events
      from public.training_sessions s
      join public.clients c on c.id = s.client_id
     where s.trainer_id = v_tr.id
       and s.status <> 'cancelled'
       and s.starts_at > now() - interval '60 days'
       and s.starts_at < now() + interval '400 days';
  else
    select coalesce(c.preferred_locale, p.locale, v_tr.default_locale), c.full_name
      into v_locale, v_name
      from public.clients c left join public.profiles p on p.user_id = c.user_id
     where c.id = v_feed.client_id;
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', s.id, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'updated_at', s.updated_at,
             'status', s.status, 'title', v_tr.display_name, 'location', s.location, 'notes', s.notes,
             'series', s.series_id is not null)
             order by s.starts_at), '[]'::jsonb)
      into v_events
      from public.training_sessions s
     where s.client_id = v_feed.client_id
       and s.status <> 'cancelled'
       and s.starts_at > now() - interval '60 days'
       and s.starts_at < now() + interval '400 days';
  end if;

  return jsonb_build_object(
    'kind', case when v_feed.client_id is null then 'trainer' else 'client' end,
    'name', v_name, 'locale', v_locale, 'tz', v_tr.timezone, 'events', v_events);
end $$;

-- =============================================================================
-- Function privileges
-- =============================================================================
revoke execute on all functions in schema public  from public, anon;
revoke execute on all functions in schema private from public, anon;

grant execute on function public.top_up_series(uuid)                                            to authenticated;
grant execute on function public.create_series(uuid, date, time, int, int, date, text, text)    to authenticated;
grant execute on function public.change_series(uuid, date, int, time, int, text, text)          to authenticated;
grant execute on function public.end_series(uuid, date, text)                                   to authenticated;
grant execute on function public.skip_series_date(uuid, date)                                   to authenticated;
grant execute on function public.retry_series_date(uuid, date)                                  to authenticated;
grant execute on function public.place_series_date(uuid, date, timestamptz, int)                to authenticated;
grant execute on function public.cancel_sessions_in_time_off(uuid)                              to authenticated;
grant execute on function public.reset_calendar_feed(uuid)                                      to authenticated;
grant execute on function public.calendar_feed(text)                                            to anon, authenticated;

-- =============================================================================
-- Daily top-up at 02:20 UTC, if pg_cron is available. Without it, sessions are
-- still topped up whenever the trainer or a client opens the app, and when a
-- calendar app fetches a subscription link.
-- =============================================================================
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('trainly-top-up-series', '20 2 * * *', 'select private.top_up_all_series()');
  else
    raise notice 'pg_cron is not available: permanent sessions are topped up when the app is used.';
  end if;
exception when others then
  raise notice 'Daily top-up not scheduled (%): permanent sessions are topped up when the app is used.', sqlerrm;
end $$;
