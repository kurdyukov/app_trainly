\set ON_ERROR_STOP 1
\set QUIET 1
-- Runs on a fresh database after all migrations (see run.sh).
-- Training plan library: library plans, assigning copies, who sees what.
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
 ('cccccccc-0000-0000-0000-000000000001','client1@x');

set role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000002',false);
insert into public.trainers (user_id, display_name) values (auth.uid(), 'Trainer B');

select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000001',false);
insert into public.trainers (user_id, display_name) values (auth.uid(), 'Trainer A');
insert into public.clients (trainer_id, full_name) values (private.current_trainer_id(), 'Client One');
insert into t.ids select 'c1', id from public.clients;

-- Two library plans (several workouts each are fine)
insert into public.training_plans (trainer_id, name, goal) values (private.current_trainer_id(), 'Beginner full body', 'Learn the basics');
insert into public.training_plans (trainer_id, name) values (private.current_trainer_id(), 'Strength 4 days');
insert into t.ids select 'lib', id from public.training_plans where name = 'Beginner full body';
insert into public.plan_workouts (trainer_id, plan_id, position, name)
  select private.current_trainer_id(), t.id('lib'), g, 'Day ' || g from generate_series(0, 4) g;
insert into public.plan_exercises (trainer_id, workout_id, exercise_id, target_sets, target_reps)
  select private.current_trainer_id(), w.id, (select id from public.exercises where name = 'Push-ups'), 3, 10
    from public.plan_workouts w where w.plan_id = t.id('lib');
select t.check((select count(*) from public.training_plans where client_id is null) = 2, 'two library plans');

-- Assign to the client: a copy
insert into t.ids select 'cp', public.copy_training_plan(t.id('lib'), t.id('c1'));
select t.check((select client_id = t.id('c1') and is_active and name = 'Beginner full body' from public.training_plans where id = t.id('cp')), 'client gets an active copy');
select t.check((select count(*) from public.plan_workouts where plan_id = t.id('cp')) = 5, 'copy has all 5 workouts');
-- Adjust the client's copy; the library plan stays
update public.plan_exercises set target_reps = 15 where workout_id in (select id from public.plan_workouts where plan_id = t.id('cp'));
select t.check((select bool_and(target_reps = 10) from public.plan_exercises pe join public.plan_workouts w on w.id = pe.workout_id where w.plan_id = t.id('lib')), 'library plan unchanged');
-- Assign another: the first is finished
insert into t.ids select 'cp2', public.copy_training_plan((select id from public.training_plans where name = 'Strength 4 days'), t.id('c1'));
select t.check((select count(*) from public.training_plans where client_id = t.id('c1') and is_active) = 1, 'one active plan after assigning another');
select t.check((select ended_on = current_date from public.training_plans where id = t.id('cp')), 'previous plan finished today');
-- Save a client's plan to the library
insert into t.ids select 'back', public.copy_training_plan(t.id('cp'), null);
select t.check((select client_id is null from public.training_plans where id = t.id('back')), 'client plan saved to the library');
select t.check((select count(*) from public.training_plans where client_id = t.id('c1') and is_active) = 1, 'saving to the library leaves the client plan alone');
-- Library workouts cannot be logged in a session
insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at) values (private.current_trainer_id(), t.id('c1'), '2027-01-04 09:00+01', '2027-01-04 10:00+01');
select t.expect_error($$select public.start_session_workout((select id from public.training_sessions limit 1), (select id from public.plan_workouts where plan_id = t.id('lib') limit 1))$$, 'log a library workout');

reset role;
update public.clients set user_id = 'cccccccc-0000-0000-0000-000000000001', joined_at = now();
set role authenticated;

select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000001',false);
select t.check((select count(*) from public.training_plans where client_id is null) = 0, 'client does not see the library');
select t.check((select count(*) from public.plan_workouts where plan_id = t.id('lib')) = 0, 'client does not see library workouts');
select t.check((select count(*) from public.training_plans) = 2, 'client sees own plans');

select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000002',false);
select t.check((select count(*) from public.training_plans) = 0, 'other trainer sees no library');
select t.expect_error($$select public.copy_training_plan(t.id('lib'), null)$$, 'other trainer copies a library plan');

reset role;
select 'PASSED: training plan library';
