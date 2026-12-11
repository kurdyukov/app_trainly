-- =============================================================================
-- Trainly: training plans, workout log and progress
--
-- Adds
--   * exercises         The exercise library. Built-in exercises (trainer_id
--                       empty) have names in English, Czech and Russian; a
--                       trainer can add their own (one name, as typed).
--   * training_plans    A client's plan: name, goal, active or finished. One
--                       active plan per client; finished plans stay as history.
--   * plan_workouts     The workouts of a plan (A, B, C ...), in order.
--   * plan_exercises    An exercise in a plan workout with its targets
--                       (sets, reps, weight, seconds) and a short cue.
--   * session_workouts  The workout done in one training session (at most one
--                       per session): which plan workout it followed.
--   * workout_entries   An exercise done in that session, in order.
--   * workout_sets      Each set: weight, reps or seconds, and whether it was
--                       done. Prefilled sets start as not done.
--   * exercise_progress (view) per session and exercise: heaviest set,
--                       estimated 1-rep max, volume. Only done sets count.
--
-- Who can do what
--   * The trainer creates and changes everything (their own workspace only).
--   * The client reads their own plans, workout logs and progress, and
--     cannot change anything.
--
-- Functions (trainer only, one transaction each)
--   * start_session_workout(session, plan_workout)  opens the log for a
--     session, prefilled from the plan and from what the client did last time.
--   * add_workout_exercise(session_workout, exercise)  adds an exercise to a
--     log, prefilled the same way.
--   * copy_training_plan(plan, client)  copies a plan to a client as their
--     new active plan.
-- =============================================================================

create type public.exercise_kind as enum ('weight_reps', 'reps', 'time');
create type public.muscle_group  as enum ('legs', 'glutes', 'back', 'chest', 'shoulders', 'arms', 'core', 'full_body', 'cardio');

-- -----------------------------------------------------------------------------
-- exercises: the library
-- -----------------------------------------------------------------------------
create table public.exercises (
  id            uuid primary key default gen_random_uuid(),
  trainer_id    uuid references public.trainers (id) on delete cascade,
  name          text not null check (length(trim(name)) between 1 and 100),
  name_cs       text check (length(name_cs) <= 100),
  name_ru       text check (length(name_ru) <= 100),
  muscle_group  public.muscle_group not null default 'full_body',
  kind          public.exercise_kind not null default 'weight_reps',
  archived      boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index exercises_trainer_idx on public.exercises (trainer_id);
create unique index exercises_trainer_name_uq on public.exercises (trainer_id, lower(name)) where trainer_id is not null;
comment on table public.exercises is 'Exercise library. trainer_id empty = built-in (names in en/cs/ru); otherwise the trainer''s own exercise.';

create trigger exercises_updated_at before update on public.exercises
  for each row execute function private.set_updated_at();

-- Can the current trainer use this exercise (built-in or their own)?
create function private.exercise_usable(p_exercise_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.exercises e
     where e.id = p_exercise_id
       and (e.trainer_id is null or e.trainer_id = private.current_trainer_id())
  );
$$;
grant execute on function private.exercise_usable(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- training_plans, plan_workouts, plan_exercises
-- -----------------------------------------------------------------------------
create table public.training_plans (
  id          uuid primary key default gen_random_uuid(),
  trainer_id  uuid not null,
  client_id   uuid not null,
  name        text not null check (length(trim(name)) between 1 and 100),
  goal        text check (length(goal) <= 500),
  is_active   boolean not null default true,
  started_on  date not null default current_date,
  ended_on    date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (trainer_id, id),
  foreign key (trainer_id, client_id) references public.clients (trainer_id, id) on delete cascade
);
create unique index training_plans_one_active_uq on public.training_plans (client_id) where is_active;
create index training_plans_client_idx on public.training_plans (client_id, started_on desc);
comment on table public.training_plans is 'A client''s training plan. One active plan per client; finished plans stay as history. Shared with the client (read only).';

create trigger training_plans_updated_at before update on public.training_plans
  for each row execute function private.set_updated_at();

create table public.plan_workouts (
  id          uuid primary key default gen_random_uuid(),
  trainer_id  uuid not null,
  plan_id     uuid not null,
  position    int not null default 0,
  name        text not null check (length(trim(name)) between 1 and 100),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (trainer_id, id),
  foreign key (trainer_id, plan_id) references public.training_plans (trainer_id, id) on delete cascade
);
create index plan_workouts_plan_idx on public.plan_workouts (plan_id, position);
comment on table public.plan_workouts is 'A workout of a plan (A, B, C ...). Sessions rotate through them in order.';

create trigger plan_workouts_updated_at before update on public.plan_workouts
  for each row execute function private.set_updated_at();

create table public.plan_exercises (
  id              uuid primary key default gen_random_uuid(),
  trainer_id      uuid not null,
  workout_id      uuid not null,
  exercise_id     uuid not null references public.exercises (id) on delete restrict,
  position        int not null default 0,
  target_sets     int not null default 3 check (target_sets between 1 and 20),
  target_reps     int check (target_reps between 1 and 1000),
  target_weight   numeric(6,2) check (target_weight between 0 and 1000),
  target_seconds  int check (target_seconds between 1 and 36000),
  note            text check (length(note) <= 300),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  foreign key (trainer_id, workout_id) references public.plan_workouts (trainer_id, id) on delete cascade
);
create index plan_exercises_workout_idx on public.plan_exercises (workout_id, position);
create index plan_exercises_exercise_idx on public.plan_exercises (exercise_id);
comment on table public.plan_exercises is 'An exercise in a plan workout, with its targets. Weight in kg.';

create trigger plan_exercises_updated_at before update on public.plan_exercises
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- session_workouts, workout_entries, workout_sets: the log
-- -----------------------------------------------------------------------------
create table public.session_workouts (
  id               uuid primary key default gen_random_uuid(),
  trainer_id       uuid not null,
  session_id       uuid not null unique,
  client_id        uuid not null,
  plan_workout_id  uuid,
  name             text check (length(name) <= 100),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (trainer_id, id),
  foreign key (trainer_id, session_id) references public.training_sessions (trainer_id, id) on delete cascade,
  foreign key (trainer_id, client_id) references public.clients (trainer_id, id) on delete cascade,
  foreign key (trainer_id, plan_workout_id) references public.plan_workouts (trainer_id, id) on delete set null (plan_workout_id)
);
create index session_workouts_client_idx on public.session_workouts (client_id);
comment on table public.session_workouts is 'The workout logged in one training session. name keeps the plan workout''s name at the time.';
comment on column public.session_workouts.client_id is 'Same as the session''s client; kept here for the client''s read access.';

create trigger session_workouts_updated_at before update on public.session_workouts
  for each row execute function private.set_updated_at();

-- The log belongs to the session's client.
create function private.session_workout_client() returns trigger
language plpgsql set search_path = '' as $$
declare v_client uuid;
begin
  select s.client_id into v_client from public.training_sessions s where s.id = new.session_id;
  if v_client is distinct from new.client_id then
    raise exception 'The workout must belong to the session''s client' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger session_workouts_client before insert or update of session_id, client_id on public.session_workouts
  for each row execute function private.session_workout_client();

create table public.workout_entries (
  id                  uuid primary key default gen_random_uuid(),
  trainer_id          uuid not null,
  session_workout_id  uuid not null,
  exercise_id         uuid not null references public.exercises (id) on delete restrict,
  position            int not null default 0,
  target_sets         int check (target_sets between 1 and 20),
  target_reps         int check (target_reps between 1 and 1000),
  target_weight       numeric(6,2) check (target_weight between 0 and 1000),
  target_seconds      int check (target_seconds between 1 and 36000),
  note                text check (length(note) <= 300),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (trainer_id, id),
  foreign key (trainer_id, session_workout_id) references public.session_workouts (trainer_id, id) on delete cascade
);
create index workout_entries_workout_idx on public.workout_entries (session_workout_id, position);
create index workout_entries_exercise_idx on public.workout_entries (exercise_id);
comment on table public.workout_entries is 'An exercise done in a session, with the plan''s targets copied at the time.';

create trigger workout_entries_updated_at before update on public.workout_entries
  for each row execute function private.set_updated_at();

create table public.workout_sets (
  id          uuid primary key default gen_random_uuid(),
  trainer_id  uuid not null,
  entry_id    uuid not null,
  set_no      int not null check (set_no between 1 and 50),
  weight_kg   numeric(6,2) check (weight_kg between 0 and 1000),
  reps        int check (reps between 0 and 1000),
  seconds     int check (seconds between 0 and 36000),
  done        boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  foreign key (trainer_id, entry_id) references public.workout_entries (trainer_id, id) on delete cascade
);
create index workout_sets_entry_idx on public.workout_sets (entry_id, set_no);
comment on table public.workout_sets is 'One set. Prefilled sets start with done = false; only done sets count as progress.';

create trigger workout_sets_updated_at before update on public.workout_sets
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.exercises        enable row level security;
alter table public.training_plans   enable row level security;
alter table public.plan_workouts    enable row level security;
alter table public.plan_exercises   enable row level security;
alter table public.session_workouts enable row level security;
alter table public.workout_entries  enable row level security;
alter table public.workout_sets     enable row level security;

-- exercises: everyone signed in sees built-ins; a trainer sees and edits their
-- own; a client sees their trainer's own exercises.
create policy exercises_select on public.exercises for select to authenticated
  using (
    trainer_id is null
    or trainer_id = (select private.current_trainer_id())
    or trainer_id in (select private.current_client_trainer_ids())
  );
create policy exercises_trainer_insert on public.exercises for insert to authenticated
  with check (trainer_id = (select private.current_trainer_id()));
create policy exercises_trainer_update on public.exercises for update to authenticated
  using (trainer_id = (select private.current_trainer_id()))
  with check (trainer_id = (select private.current_trainer_id()));
create policy exercises_trainer_delete on public.exercises for delete to authenticated
  using (trainer_id = (select private.current_trainer_id()));

-- Plans and logs: the trainer does everything in their workspace ...
create policy training_plans_trainer_all on public.training_plans for all to authenticated
  using (trainer_id = (select private.current_trainer_id()))
  with check (trainer_id = (select private.current_trainer_id()));
create policy plan_workouts_trainer_all on public.plan_workouts for all to authenticated
  using (trainer_id = (select private.current_trainer_id()))
  with check (trainer_id = (select private.current_trainer_id()));
create policy plan_exercises_trainer_all on public.plan_exercises for all to authenticated
  using (trainer_id = (select private.current_trainer_id()))
  with check (trainer_id = (select private.current_trainer_id()) and private.exercise_usable(exercise_id));
create policy session_workouts_trainer_all on public.session_workouts for all to authenticated
  using (trainer_id = (select private.current_trainer_id()))
  with check (trainer_id = (select private.current_trainer_id()));
create policy workout_entries_trainer_all on public.workout_entries for all to authenticated
  using (trainer_id = (select private.current_trainer_id()))
  with check (trainer_id = (select private.current_trainer_id()) and private.exercise_usable(exercise_id));
create policy workout_sets_trainer_all on public.workout_sets for all to authenticated
  using (trainer_id = (select private.current_trainer_id()))
  with check (trainer_id = (select private.current_trainer_id()));

-- ... and the client only reads their own.
create policy training_plans_client_select on public.training_plans for select to authenticated
  using (client_id in (select private.current_client_ids()));
create policy plan_workouts_client_select on public.plan_workouts for select to authenticated
  using (plan_id in (select p.id from public.training_plans p where p.client_id in (select private.current_client_ids())));
create policy plan_exercises_client_select on public.plan_exercises for select to authenticated
  using (workout_id in (
    select w.id from public.plan_workouts w join public.training_plans p on p.id = w.plan_id
     where p.client_id in (select private.current_client_ids())));
create policy session_workouts_client_select on public.session_workouts for select to authenticated
  using (client_id in (select private.current_client_ids()));
create policy workout_entries_client_select on public.workout_entries for select to authenticated
  using (session_workout_id in (select w.id from public.session_workouts w where w.client_id in (select private.current_client_ids())));
create policy workout_sets_client_select on public.workout_sets for select to authenticated
  using (entry_id in (
    select e.id from public.workout_entries e join public.session_workouts w on w.id = e.session_workout_id
     where w.client_id in (select private.current_client_ids())));

grant select, insert, update, delete on public.exercises        to authenticated;
grant select, insert, update, delete on public.training_plans   to authenticated;
grant select, insert, update, delete on public.plan_workouts    to authenticated;
grant select, insert, update, delete on public.plan_exercises   to authenticated;
grant select, insert, update, delete on public.session_workouts to authenticated;
grant select, insert, update, delete on public.workout_entries  to authenticated;
grant select, insert, update, delete on public.workout_sets     to authenticated;
grant all on public.exercises, public.training_plans, public.plan_workouts, public.plan_exercises,
             public.session_workouts, public.workout_entries, public.workout_sets to service_role;

-- -----------------------------------------------------------------------------
-- exercise_progress: one row per session and exercise (done sets only)
-- Reads through the caller's own access rules (security_invoker).
-- Estimated 1-rep max uses the Epley formula: weight x (1 + reps / 30).
-- -----------------------------------------------------------------------------
create view public.exercise_progress with (security_invoker = true) as
select
  w.client_id,
  w.session_id,
  s.starts_at,
  e.exercise_id,
  e.id                                                   as entry_id,
  count(*)::int                                          as sets_done,
  max(ws.weight_kg)                                      as max_weight,
  (array_agg(ws.reps order by ws.weight_kg desc nulls last, ws.reps desc nulls last))[1] as reps_at_max,
  max(ws.reps)                                           as max_reps,
  max(ws.seconds)                                        as max_seconds,
  coalesce(sum(ws.reps), 0)::int                         as total_reps,
  coalesce(sum(ws.weight_kg * ws.reps), 0)               as volume,
  round(max(ws.weight_kg * (1 + coalesce(ws.reps, 0) / 30.0)), 1) as est_1rm
from public.workout_sets ws
join public.workout_entries e  on e.id = ws.entry_id
join public.session_workouts w on w.id = e.session_workout_id
join public.training_sessions s on s.id = w.session_id
where ws.done and s.status <> 'cancelled'
group by w.client_id, w.session_id, s.starts_at, e.exercise_id, e.id;
comment on view public.exercise_progress is 'Per session and exercise: heaviest set, estimated 1RM (Epley), volume. Done sets only.';
grant select on public.exercise_progress to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Prefill: sets for one exercise, from the targets and from last time
-- -----------------------------------------------------------------------------
-- Adds p_sets sets to an entry. Each set's numbers come from the same set the
-- client did last time for this exercise (done sets of their latest earlier
-- session), else from the last set of that time, else from the targets.
create function private.prefill_sets(
  p_entry_id uuid, p_client_id uuid, p_exercise_id uuid, p_before timestamptz,
  p_sets int, p_reps int, p_weight numeric, p_seconds int
) returns void
language plpgsql set search_path = '' as $$
declare
  v_trainer uuid := private.current_trainer_id();
  v_last uuid;
  v_count int;
  i int;
  v_weight numeric;
  v_reps int;
  v_seconds int;
begin
  select e.id into v_last
    from public.workout_entries e
    join public.session_workouts w on w.id = e.session_workout_id
    join public.training_sessions s on s.id = w.session_id
   where w.client_id = p_client_id and e.exercise_id = p_exercise_id
     and s.starts_at < p_before and s.status <> 'cancelled'
     and exists (select 1 from public.workout_sets x where x.entry_id = e.id and x.done)
   order by s.starts_at desc, e.position desc
   limit 1;

  select count(*) into v_count from public.workout_sets where entry_id = p_entry_id;

  for i in 1 .. greatest(coalesce(p_sets, 3), 1) loop
    v_weight := null; v_reps := null; v_seconds := null;
    if v_last is not null then
      select x.weight_kg, x.reps, x.seconds into v_weight, v_reps, v_seconds
        from public.workout_sets x
       where x.entry_id = v_last and x.done
       order by (x.set_no = i) desc, x.set_no desc
       limit 1;
    end if;
    insert into public.workout_sets (trainer_id, entry_id, set_no, weight_kg, reps, seconds)
    values (v_trainer, p_entry_id, v_count + i,
            coalesce(v_weight, p_weight),
            coalesce(p_reps, v_reps),
            coalesce(p_seconds, v_seconds));
  end loop;
end $$;

-- Opens the workout log of a session. With a plan workout, its exercises and
-- targets are copied in and the sets prefilled; without one, the log starts
-- empty. Returns the session_workouts id.
create function public.start_session_workout(p_session_id uuid, p_plan_workout_id uuid default null)
returns uuid
language plpgsql set search_path = '' as $$
declare
  v_trainer uuid := private.current_trainer_id();
  v_session public.training_sessions;
  v_workout public.plan_workouts;
  v_id uuid;
  v_entry uuid;
  pe record;
begin
  if v_trainer is null then
    raise exception 'Only the trainer can do this' using errcode = '42501';
  end if;
  select * into v_session from public.training_sessions where id = p_session_id and trainer_id = v_trainer;
  if not found then
    raise exception 'Session not found' using errcode = '42501';
  end if;
  if v_session.status in ('cancelled', 'no_show') then
    raise exception 'This session did not take place' using errcode = '22023';
  end if;
  if exists (select 1 from public.session_workouts where session_id = p_session_id) then
    raise exception 'This session already has a workout' using errcode = '22023';
  end if;

  if p_plan_workout_id is not null then
    select w.* into v_workout
      from public.plan_workouts w join public.training_plans p on p.id = w.plan_id
     where w.id = p_plan_workout_id and w.trainer_id = v_trainer and p.client_id = v_session.client_id;
    if not found then
      raise exception 'Workout not found' using errcode = '22023';
    end if;
  end if;

  insert into public.session_workouts (trainer_id, session_id, client_id, plan_workout_id, name)
  values (v_trainer, p_session_id, v_session.client_id, v_workout.id, v_workout.name)
  returning id into v_id;

  if v_workout.id is not null then
    for pe in
      select * from public.plan_exercises where workout_id = v_workout.id order by position, created_at
    loop
      insert into public.workout_entries (trainer_id, session_workout_id, exercise_id, position,
                                          target_sets, target_reps, target_weight, target_seconds, note)
      values (v_trainer, v_id, pe.exercise_id, pe.position,
              pe.target_sets, pe.target_reps, pe.target_weight, pe.target_seconds, pe.note)
      returning id into v_entry;
      perform private.prefill_sets(v_entry, v_session.client_id, pe.exercise_id, v_session.starts_at,
                                   pe.target_sets, pe.target_reps, pe.target_weight, pe.target_seconds);
    end loop;
  end if;
  return v_id;
end $$;

-- Adds an exercise to a session's log with 3 sets prefilled from last time.
create function public.add_workout_exercise(p_session_workout_id uuid, p_exercise_id uuid)
returns uuid
language plpgsql set search_path = '' as $$
declare
  v_trainer uuid := private.current_trainer_id();
  v_w public.session_workouts;
  v_starts timestamptz;
  v_pos int;
  v_entry uuid;
begin
  select * into v_w from public.session_workouts where id = p_session_workout_id and trainer_id = v_trainer;
  if not found then
    raise exception 'Workout not found' using errcode = '42501';
  end if;
  if not private.exercise_usable(p_exercise_id) then
    raise exception 'Exercise not found' using errcode = '22023';
  end if;
  select starts_at into v_starts from public.training_sessions where id = v_w.session_id;
  select coalesce(max(position), -1) + 1 into v_pos from public.workout_entries where session_workout_id = v_w.id;

  insert into public.workout_entries (trainer_id, session_workout_id, exercise_id, position)
  values (v_trainer, v_w.id, p_exercise_id, v_pos)
  returning id into v_entry;
  perform private.prefill_sets(v_entry, v_w.client_id, p_exercise_id, v_starts, 3, null, null, null);
  return v_entry;
end $$;

-- Copies a plan (any of the trainer's clients) to a client as their new active
-- plan. Their current active plan, if any, is finished today.
create function public.copy_training_plan(p_plan_id uuid, p_client_id uuid)
returns uuid
language plpgsql set search_path = '' as $$
declare
  v_trainer uuid := private.current_trainer_id();
  v_src public.training_plans;
  v_id uuid;
  v_w uuid;
  w record;
begin
  select * into v_src from public.training_plans where id = p_plan_id and trainer_id = v_trainer;
  if not found then
    raise exception 'Plan not found' using errcode = '42501';
  end if;
  if not exists (select 1 from public.clients where id = p_client_id and trainer_id = v_trainer) then
    raise exception 'Client not found' using errcode = '42501';
  end if;

  update public.training_plans set is_active = false, ended_on = current_date
   where client_id = p_client_id and is_active;

  insert into public.training_plans (trainer_id, client_id, name, goal)
  values (v_trainer, p_client_id, v_src.name, v_src.goal)
  returning id into v_id;

  for w in select * from public.plan_workouts where plan_id = v_src.id order by position, created_at loop
    insert into public.plan_workouts (trainer_id, plan_id, position, name)
    values (v_trainer, v_id, w.position, w.name)
    returning id into v_w;
    insert into public.plan_exercises (trainer_id, workout_id, exercise_id, position,
                                       target_sets, target_reps, target_weight, target_seconds, note)
    select v_trainer, v_w, exercise_id, position, target_sets, target_reps, target_weight, target_seconds, note
      from public.plan_exercises where workout_id = w.id;
  end loop;
  return v_id;
end $$;

revoke execute on function private.prefill_sets(uuid, uuid, uuid, timestamptz, int, int, numeric, int) from public, anon;
revoke execute on function public.start_session_workout(uuid, uuid) from public, anon;
revoke execute on function public.add_workout_exercise(uuid, uuid) from public, anon;
revoke execute on function public.copy_training_plan(uuid, uuid) from public, anon;
revoke execute on function private.exercise_usable(uuid) from public, anon;
grant execute on function private.prefill_sets(uuid, uuid, uuid, timestamptz, int, int, numeric, int) to authenticated;
grant execute on function public.start_session_workout(uuid, uuid) to authenticated;
grant execute on function public.add_workout_exercise(uuid, uuid) to authenticated;
grant execute on function public.copy_training_plan(uuid, uuid) to authenticated;
grant execute on function private.exercise_usable(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Built-in exercises (English, Czech, Russian)
-- -----------------------------------------------------------------------------
insert into public.exercises (name, name_cs, name_ru, muscle_group, kind) values
  -- legs
  ('Back squat',               'Dřep s činkou na zádech',     'Приседания со штангой',            'legs', 'weight_reps'),
  ('Front squat',              'Přední dřep',                 'Фронтальные приседания',           'legs', 'weight_reps'),
  ('Goblet squat',             'Goblet dřep',                 'Гоблет-присед',                    'legs', 'weight_reps'),
  ('Bodyweight squat',         'Dřep s vlastní vahou',        'Приседания без веса',              'legs', 'reps'),
  ('Leg press',                'Legpress',                    'Жим ногами',                       'legs', 'weight_reps'),
  ('Walking lunges',           'Výpady v chůzi',              'Выпады в ходьбе',                  'legs', 'weight_reps'),
  ('Reverse lunges',           'Výpady vzad',                 'Обратные выпады',                  'legs', 'weight_reps'),
  ('Bulgarian split squat',    'Bulharský dřep',              'Болгарские сплит-приседания',      'legs', 'weight_reps'),
  ('Step-ups',                 'Výstupy na bednu',            'Зашагивания на платформу',         'legs', 'weight_reps'),
  ('Leg extension',            'Předkopávání',                'Разгибания ног в тренажёре',       'legs', 'weight_reps'),
  ('Leg curl',                 'Zakopávání',                  'Сгибания ног в тренажёре',         'legs', 'weight_reps'),
  ('Calf raises',              'Výpony na lýtka',             'Подъёмы на носки',                 'legs', 'weight_reps'),
  ('Wall sit',                 'Sed u zdi',                   'Стульчик у стены',                 'legs', 'time'),
  -- glutes
  ('Romanian deadlift',        'Rumunský mrtvý tah',          'Румынская тяга',                   'glutes', 'weight_reps'),
  ('Hip thrust',               'Hip thrust',                  'Ягодичный мост со штангой',        'glutes', 'weight_reps'),
  ('Glute bridge',             'Glute bridge',                'Ягодичный мостик',                 'glutes', 'reps'),
  ('Cable kickback',           'Zanožování na kladce',        'Отведение ноги в кроссовере',      'glutes', 'weight_reps'),
  ('Hip abduction machine',    'Unožování na stroji',         'Отведение бедра в тренажёре',      'glutes', 'weight_reps'),
  ('Good morning',             'Good morning',                'Гуд морнинг',                      'glutes', 'weight_reps'),
  -- back
  ('Deadlift',                 'Mrtvý tah',                   'Становая тяга',                    'back', 'weight_reps'),
  ('Pull-ups',                 'Shyby',                       'Подтягивания',                     'back', 'reps'),
  ('Assisted pull-ups',        'Shyby s dopomocí',            'Подтягивания в гравитроне',        'back', 'weight_reps'),
  ('Lat pulldown',             'Stahování kladky k hrudi',    'Тяга верхнего блока',              'back', 'weight_reps'),
  ('Seated cable row',         'Přítahy kladky vsedě',        'Тяга нижнего блока',               'back', 'weight_reps'),
  ('Barbell row',              'Přítahy činky v předklonu',   'Тяга штанги в наклоне',            'back', 'weight_reps'),
  ('One-arm dumbbell row',     'Přítah jednoručky',           'Тяга гантели одной рукой',         'back', 'weight_reps'),
  ('Inverted row',             'Přítahy v podporu ležmo',     'Австралийские подтягивания',       'back', 'reps'),
  ('Back extension',           'Hyperextenze',                'Гиперэкстензия',                   'back', 'reps'),
  ('Face pull',                'Face pull',                   'Тяга к лицу',                      'back', 'weight_reps'),
  -- chest
  ('Bench press',              'Bench press',                 'Жим штанги лёжа',                  'chest', 'weight_reps'),
  ('Incline bench press',      'Bench press na šikmé lavici', 'Жим штанги на наклонной скамье',   'chest', 'weight_reps'),
  ('Dumbbell bench press',     'Tlaky s jednoručkami',        'Жим гантелей лёжа',                'chest', 'weight_reps'),
  ('Incline dumbbell press',   'Tlaky s jednoručkami na šikmé lavici', 'Жим гантелей на наклонной скамье', 'chest', 'weight_reps'),
  ('Dumbbell fly',             'Rozpažování s jednoručkami',  'Разводка гантелей',                'chest', 'weight_reps'),
  ('Cable crossover',          'Křížení kladek',              'Сведение рук в кроссовере',        'chest', 'weight_reps'),
  ('Chest press machine',      'Tlaky na stroji',             'Жим в тренажёре',                  'chest', 'weight_reps'),
  ('Push-ups',                 'Kliky',                       'Отжимания',                        'chest', 'reps'),
  ('Dips',                     'Kliky na bradlech',           'Отжимания на брусьях',             'chest', 'reps'),
  -- shoulders
  ('Overhead press',           'Tlak nad hlavu',              'Жим штанги стоя',                  'shoulders', 'weight_reps'),
  ('Seated dumbbell press',    'Tlaky s jednoručkami vsedě',  'Жим гантелей сидя',                'shoulders', 'weight_reps'),
  ('Arnold press',             'Arnold press',                'Жим Арнольда',                     'shoulders', 'weight_reps'),
  ('Lateral raise',            'Upažování s jednoručkami',    'Махи гантелями в стороны',         'shoulders', 'weight_reps'),
  ('Front raise',              'Předpažování',                'Подъём гантелей перед собой',      'shoulders', 'weight_reps'),
  ('Rear delt fly',            'Rozpažování v předklonu',     'Разводка в наклоне',               'shoulders', 'weight_reps'),
  ('Upright row',              'Přítahy k bradě',             'Тяга к подбородку',                'shoulders', 'weight_reps'),
  -- arms
  ('Biceps curl',              'Bicepsový zdvih',             'Сгибание рук с гантелями',         'arms', 'weight_reps'),
  ('Barbell curl',             'Bicepsový zdvih s osou',      'Сгибание рук со штангой',          'arms', 'weight_reps'),
  ('Hammer curl',              'Kladivový zdvih',             'Молотки',                          'arms', 'weight_reps'),
  ('Triceps pushdown',         'Stahování kladky na triceps', 'Разгибание рук на блоке',          'arms', 'weight_reps'),
  ('Overhead triceps extension', 'Tricepsové tlaky za hlavou', 'Французский жим',                 'arms', 'weight_reps'),
  ('Close-grip bench press',   'Bench press úzkým úchopem',   'Жим узким хватом',                 'arms', 'weight_reps'),
  ('Bench dips',               'Kliky na lavičce',            'Обратные отжимания от скамьи',     'arms', 'reps'),
  -- core
  ('Plank',                    'Plank',                       'Планка',                           'core', 'time'),
  ('Side plank',               'Boční plank',                 'Боковая планка',                   'core', 'time'),
  ('Crunches',                 'Sedy-lehy',                   'Скручивания',                      'core', 'reps'),
  ('Hanging leg raise',        'Zvedání nohou ve visu',       'Подъём ног в висе',                'core', 'reps'),
  ('Russian twist',            'Ruský twist',                 'Русские скручивания',              'core', 'reps'),
  ('Dead bug',                 'Dead bug',                    'Мёртвый жук',                      'core', 'reps'),
  ('Bird dog',                 'Bird dog',                    'Птица-собака',                     'core', 'reps'),
  ('Pallof press',             'Pallof press',                'Пресс Паллофа',                    'core', 'weight_reps'),
  ('Ab wheel rollout',         'Kolečko na břicho',           'Ролик для пресса',                 'core', 'reps'),
  -- full body
  ('Kettlebell swing',         'Švih s kettlebellem',         'Махи гирей',                       'full_body', 'weight_reps'),
  ('Farmer''s walk',           'Farmářská chůze',             'Прогулка фермера',                 'full_body', 'time'),
  ('Burpees',                  'Angličáky',                   'Бёрпи',                            'full_body', 'reps'),
  ('Thruster',                 'Thruster',                    'Трастер',                          'full_body', 'weight_reps'),
  ('Clean',                    'Přemístění',                  'Взятие на грудь',                  'full_body', 'weight_reps'),
  ('Turkish get-up',           'Turecký vztyk',               'Турецкий подъём',                  'full_body', 'weight_reps'),
  ('Medicine ball slam',       'Hody medicinbalem o zem',     'Броски медбола в пол',             'full_body', 'weight_reps'),
  ('Battle ropes',             'Battle ropes',                'Канаты',                           'full_body', 'time'),
  -- cardio
  ('Treadmill',                'Běžecký pás',                 'Беговая дорожка',                  'cardio', 'time'),
  ('Stationary bike',          'Rotoped',                     'Велотренажёр',                     'cardio', 'time'),
  ('Rowing machine',           'Veslařský trenažér',          'Гребной тренажёр',                 'cardio', 'time'),
  ('Elliptical',               'Eliptický trenažér',          'Эллипсоид',                        'cardio', 'time'),
  ('Jump rope',                'Švihadlo',                    'Скакалка',                         'cardio', 'time'),
  ('Stair climber',            'Schodový trenažér',           'Степпер',                          'cardio', 'time'),
  ('Jumping jacks',            'Skákací panák',               'Джампинг-джек',                    'cardio', 'reps'),
  ('Mountain climbers',        'Horolezec',                   'Скалолаз',                         'cardio', 'reps'),
  ('Box jumps',                'Výskoky na bednu',            'Запрыгивания на тумбу',            'cardio', 'reps');
