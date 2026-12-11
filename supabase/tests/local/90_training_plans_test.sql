\set ON_ERROR_STOP 1
\set QUIET 1
-- Runs on a fresh database after all migrations (see run.sh).
-- Training plans, workout log and progress: prefill, who can read and write.

create schema if not exists t;
grant usage on schema t to authenticated, anon;
create or replace function t.expect_error(p_sql text, p_label text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'EXPECTED ERROR but succeeded: %', p_label;
exception when others then
  if sqlerrm like 'EXPECTED ERROR%' then raise; end if;
  raise notice 'ok (blocked as expected) %: %', p_label, sqlerrm;
end $$;
grant execute on function t.expect_error(text,text) to authenticated, anon;
create or replace function t.check(p_ok boolean, p_label text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok,false) then raise exception 'CHECK FAILED: %', p_label; end if;
  raise notice 'ok %', p_label;
end $$;
grant execute on function t.check(boolean,text) to authenticated, anon;
create table t.ids (k text primary key, v uuid);
grant all on t.ids to authenticated;
create function t.id(k text) returns uuid language sql stable as $$ select v from t.ids where ids.k = id.k $$;
grant execute on function t.id(text) to authenticated;

insert into auth.users (id, email) values
 ('aaaaaaaa-0000-0000-0000-000000000001','trainerA@x'),
 ('aaaaaaaa-0000-0000-0000-000000000002','trainerB@x'),
 ('cccccccc-0000-0000-0000-000000000001','client1@x'),
 ('cccccccc-0000-0000-0000-000000000002','client2@x');

set role authenticated;
-- ===== Trainer B, with a custom exercise of their own
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000002',false);
insert into public.trainers (user_id, display_name) values (auth.uid(), 'Trainer B');
insert into public.exercises (trainer_id, name) values (private.current_trainer_id(), 'B secret move');
insert into t.ids select 'exB', id from public.exercises where name = 'B secret move';
select t.expect_error($$insert into public.exercises (trainer_id, name) values (null, 'Fake built-in')$$, 'trainer adds a built-in exercise');
update public.exercises set name = 'Hacked' where name = 'Plank';
select t.check((select count(*) from public.exercises where name = 'Hacked') = 0, 'trainer cannot rename a built-in exercise');

-- ===== Trainer A: client, plan with workouts A and B, sessions
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000001',false);
insert into public.trainers (user_id, display_name) values (auth.uid(), 'Trainer A');
select t.check((select count(*) from public.exercises where trainer_id is null) >= 60, 'built-in library is there');
select t.check((select count(*) from public.exercises where name = 'B secret move') = 0, 'other trainer''s exercises are hidden');
insert into public.clients (trainer_id, full_name) values (private.current_trainer_id(), 'Client One');
insert into public.clients (trainer_id, full_name) values (private.current_trainer_id(), 'Client Two');
insert into t.ids select 'c1', id from public.clients where full_name = 'Client One';
insert into t.ids select 'c2', id from public.clients where full_name = 'Client Two';
insert into t.ids select 'squat', id from public.exercises where name = 'Back squat';
insert into t.ids select 'plank', id from public.exercises where name = 'Plank';
insert into t.ids select 'bench', id from public.exercises where name = 'Bench press';
insert into public.exercises (trainer_id, name, muscle_group) values (private.current_trainer_id(), 'Sled push', 'legs');
insert into t.ids select 'sled', id from public.exercises where name = 'Sled push';

insert into public.training_plans (trainer_id, client_id, name, goal) values (private.current_trainer_id(), t.id('c1'), 'Strength', 'Squat 80');
insert into t.ids select 'plan', id from public.training_plans where client_id = t.id('c1');
select t.expect_error($$insert into public.training_plans (trainer_id, client_id, name) values (private.current_trainer_id(), t.id('c1'), 'Second')$$, 'two active plans for one client');
insert into public.plan_workouts (trainer_id, plan_id, position, name) values (private.current_trainer_id(), t.id('plan'), 0, 'Legs'), (private.current_trainer_id(), t.id('plan'), 1, 'Upper');
insert into t.ids select 'wA', id from public.plan_workouts where name = 'Legs';
insert into t.ids select 'wB', id from public.plan_workouts where name = 'Upper';
insert into public.plan_exercises (trainer_id, workout_id, exercise_id, position, target_sets, target_reps, target_weight)
  values (private.current_trainer_id(), t.id('wA'), t.id('squat'), 0, 3, 8, 50);
insert into public.plan_exercises (trainer_id, workout_id, exercise_id, position, target_sets, target_seconds)
  values (private.current_trainer_id(), t.id('wA'), t.id('plank'), 1, 2, 45);
insert into public.plan_exercises (trainer_id, workout_id, exercise_id, position, target_sets, target_reps)
  values (private.current_trainer_id(), t.id('wB'), t.id('bench'), 0, 3, 10);
select t.expect_error($$insert into public.plan_exercises (trainer_id, workout_id, exercise_id) values (private.current_trainer_id(), t.id('wA'), t.id('exB'))$$, 'plan uses another trainer''s exercise');

insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at, status) values
  (private.current_trainer_id(), t.id('c1'), '2027-01-04 09:00+01', '2027-01-04 10:00+01', 'completed'),
  (private.current_trainer_id(), t.id('c1'), '2027-01-11 09:00+01', '2027-01-11 10:00+01', 'confirmed'),
  (private.current_trainer_id(), t.id('c1'), '2027-01-13 09:00+01', '2027-01-13 10:00+01', 'cancelled'),
  (private.current_trainer_id(), t.id('c2'), '2027-01-04 11:00+01', '2027-01-04 12:00+01', 'confirmed');
insert into t.ids select 's1', id from public.training_sessions where client_id = t.id('c1') and starts_at = '2027-01-04 09:00+01';
insert into t.ids select 's2', id from public.training_sessions where client_id = t.id('c1') and starts_at = '2027-01-11 09:00+01';
insert into t.ids select 's3', id from public.training_sessions where client_id = t.id('c1') and status = 'cancelled';
insert into t.ids select 's4', id from public.training_sessions where client_id = t.id('c2');

-- First session: prefilled from the plan targets
insert into t.ids select 'sw1', public.start_session_workout(t.id('s1'), t.id('wA'));
select t.check((select name from public.session_workouts where id = t.id('sw1')) = 'Legs', 'log keeps the workout name');
select t.check((select count(*) from public.workout_entries where session_workout_id = t.id('sw1')) = 2, 'log has the plan''s exercises');
select t.check((select count(*) from public.workout_sets s join public.workout_entries e on e.id = s.entry_id
                where e.session_workout_id = t.id('sw1') and e.exercise_id = t.id('squat') and s.weight_kg = 50 and s.reps = 8 and not s.done) = 3,
               'squat: 3 sets of 50 x 8 prefilled, not done');
select t.check((select count(*) from public.workout_sets s join public.workout_entries e on e.id = s.entry_id
                where e.session_workout_id = t.id('sw1') and e.exercise_id = t.id('plank') and s.seconds = 45) = 2, 'plank: 2 sets of 45 s');
select t.expect_error($$select public.start_session_workout(t.id('s1'), t.id('wB'))$$, 'second workout on one session');
select t.expect_error($$select public.start_session_workout(t.id('s3'), t.id('wA'))$$, 'workout on a cancelled session');
select t.expect_error($$select public.start_session_workout(t.id('s4'), t.id('wA'))$$, 'plan workout of another client');

-- Do the sets: heavier on sets 2 and 3, last set not finished
update public.workout_sets s set done = true, weight_kg = case s.set_no when 1 then 50 else 55 end
  from public.workout_entries e where e.id = s.entry_id and e.session_workout_id = t.id('sw1') and e.exercise_id = t.id('squat');
update public.workout_sets s set reps = 6 from public.workout_entries e
 where e.id = s.entry_id and e.session_workout_id = t.id('sw1') and e.exercise_id = t.id('squat') and s.set_no = 3;
insert into t.ids select 'e_sled', public.add_workout_exercise(t.id('sw1'), t.id('sled'));
select t.check((select count(*) from public.workout_sets where entry_id = t.id('e_sled')) = 3, 'added exercise gets 3 sets');
select t.expect_error($$select public.add_workout_exercise(t.id('sw1'), t.id('exB'))$$, 'log uses another trainer''s exercise');

select t.check((select max_weight = 55 and reps_at_max = 8 and sets_done = 3 and volume = 50*8 + 55*8 + 55*6 and est_1rm = 69.7
                  from public.exercise_progress where session_id = t.id('s1') and exercise_id = t.id('squat')), 'progress: heaviest set, volume, est. 1RM');
select t.check((select count(*) from public.exercise_progress where session_id = t.id('s1') and exercise_id = t.id('plank')) = 0, 'progress: undone sets do not count');

-- Second session: prefilled from last time, plan reps win
update public.plan_exercises set target_sets = 4 where exercise_id = t.id('squat');
insert into t.ids select 'sw2', public.start_session_workout(t.id('s2'), t.id('wA'));
select t.check((select array_agg(s.weight_kg::int || 'x' || s.reps order by s.set_no) from public.workout_sets s join public.workout_entries e on e.id = s.entry_id
                 where e.session_workout_id = t.id('sw2') and e.exercise_id = t.id('squat')) = array['50x8','55x8','55x8','55x8'],
               'squat prefilled from last time per set, extra set copies the last one');

-- Empty log
reset role;
update public.training_sessions set status = 'confirmed' where id = t.id('s4');
set role authenticated;
insert into t.ids select 'sw4', public.start_session_workout(t.id('s4'), null);
select t.check((select count(*) from public.workout_entries where session_workout_id = t.id('sw4')) = 0, 'empty log starts with no exercises');
select t.expect_error($$insert into public.session_workouts (trainer_id, session_id, client_id) values (private.current_trainer_id(), t.id('s3'), t.id('c2'))$$, 'log for the wrong client');

-- Copy the plan to client 2
insert into t.ids select 'plan2', public.copy_training_plan(t.id('plan'), t.id('c2'));
select t.check((select count(*) from public.plan_exercises pe join public.plan_workouts w on w.id = pe.workout_id where w.plan_id = t.id('plan2')) = 3, 'copied plan has all exercises');
insert into t.ids select 'plan3', public.copy_training_plan(t.id('plan'), t.id('c2'));
select t.check((select count(*) from public.training_plans where client_id = t.id('c2') and is_active) = 1, 'copying again finishes the old plan');

-- Link client 1
reset role;
update public.clients set user_id = 'cccccccc-0000-0000-0000-000000000001', joined_at = now() where id = (select v from t.ids where k = 'c1');
set role authenticated;

-- ===== Trainer B sees none of it and cannot write into A's workspace
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000002',false);
select t.check((select count(*) from public.training_plans) = 0, 'other trainer: no plans');
select t.check((select count(*) from public.workout_sets) = 0, 'other trainer: no sets');
select t.check((select count(*) from public.exercise_progress) = 0, 'other trainer: no progress');
select t.expect_error($$select public.start_session_workout(t.id('s2'), null)$$, 'other trainer starts a workout');
select t.expect_error($$select public.copy_training_plan(t.id('plan'), t.id('c1'))$$, 'other trainer copies a plan');

-- ===== Client 1 reads, cannot change
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000001',false);
select t.check((select count(*) from public.training_plans) = 1, 'client reads own plan');
select t.check((select count(*) from public.plan_exercises) = 3, 'client reads plan exercises');
select t.check((select count(*) from public.session_workouts) = 2, 'client reads own workout logs only');
select t.check((select count(*) from public.workout_sets) > 0, 'client reads sets');
select t.check((select count(*) from public.exercise_progress) = 1, 'client reads own progress');
select t.check((select count(*) from public.exercises where name = 'Sled push') = 1, 'client sees trainer''s own exercise');
update public.workout_sets set weight_kg = 200;
select t.check((select max(weight_kg) from public.workout_sets) < 200, 'client cannot change sets');
update public.training_plans set name = 'x';
select t.check((select name from public.training_plans) = 'Strength', 'client cannot change the plan');
delete from public.workout_entries;
select t.check((select count(*) from public.workout_entries) > 0, 'client cannot delete exercises');
select t.expect_error($$insert into public.training_plans (trainer_id, client_id, name) select trainer_id, id, 'mine' from public.clients$$, 'client creates a plan');
select t.expect_error($$select public.start_session_workout(t.id('s2'), null)$$, 'client starts a workout');
select t.expect_error($$select public.add_workout_exercise(t.id('sw2'), t.id('plank'))$$, 'client adds an exercise');

-- ===== Client 2 (not linked) sees nothing of client 1
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000002',false);
select t.check((select count(*) from public.session_workouts) = 0, 'unlinked login sees no logs');

-- ===== Deleting the plan workout keeps the log
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000001',false);
delete from public.plan_workouts where id = t.id('wA');
select t.check((select plan_workout_id is null and name = 'Legs' from public.session_workouts where id = t.id('sw1')), 'log survives a deleted plan workout');

reset role;
select 'PASSED: training plans and workout log';
