\set ON_ERROR_STOP 1
\set QUIET 1
-- Runs on a fresh database after all migrations (see run.sh).
-- Shared client info, private trainer notes and session notes: who can read
-- and write what.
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
-- ===== Trainer B, for isolation checks
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000002',false);
insert into public.trainers (user_id, display_name) values (auth.uid(), 'Trainer B');

-- ===== Trainer A: two clients, shared info, private notes, a session with both notes
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000001',false);
insert into public.trainers (user_id, display_name) values (auth.uid(), 'Trainer A');
insert into public.clients (trainer_id, full_name, birth_date, goals, health_notes, emergency_contact)
  values (private.current_trainer_id(), 'Client One', '1990-05-01', 'Run 10 km', 'Knee injury 2024', 'Jana +420 111');
insert into public.clients (trainer_id, full_name) values (private.current_trainer_id(), 'Client Two');
insert into t.ids select 'c1', id from public.clients where full_name = 'Client One';
insert into t.ids select 'c2', id from public.clients where full_name = 'Client Two';
update public.clients set goals = 'Run a half marathon' where id = t.id('c1');

insert into public.client_notes (trainer_id, client_id, body)
  values (private.current_trainer_id(), t.id('c1'), 'Prefers mornings, pay attention to the left knee');
select t.expect_error($$insert into public.client_notes (trainer_id, client_id, body) values (private.current_trainer_id(), t.id('c1'), '   ')$$, 'empty private note');

insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at, notes)
  values (private.current_trainer_id(), t.id('c1'), '2027-01-04 09:00+01', '2027-01-04 10:00+01', 'Great squats today');
insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at)
  values (private.current_trainer_id(), t.id('c2'), '2027-01-04 11:00+01', '2027-01-04 12:00+01');
insert into t.ids select 's1', id from public.training_sessions where client_id = t.id('c1');
insert into t.ids select 's2', id from public.training_sessions where client_id = t.id('c2');
insert into public.session_private_notes (session_id, trainer_id, body)
  values (t.id('s1'), private.current_trainer_id(), 'Watch the left knee on lunges');
-- The app saves with an upsert
insert into public.session_private_notes (session_id, trainer_id, body)
  values (t.id('s1'), private.current_trainer_id(), 'Watch the left knee on lunges and step-ups')
  on conflict (session_id) do update set body = excluded.body, trainer_id = excluded.trainer_id;
select t.check((select body from public.session_private_notes where session_id = t.id('s1')) like '%step-ups', 'trainer updates private session note');
update public.training_sessions set notes = 'Great squats, try 5 kg more next time' where id = t.id('s1');
update public.clients set start_weight_kg = 95.5, height_cm = 172 where id = t.id('c2');
select t.check((select height_cm from public.clients where id = t.id('c2')) = 172, 'trainer sets height and start weight');

-- Invite and link the two clients
reset role;
update public.clients set user_id = 'cccccccc-0000-0000-0000-000000000001', joined_at = now() where id = (select v from t.ids where k = 'c1');
update public.clients set user_id = 'cccccccc-0000-0000-0000-000000000002', joined_at = now() where id = (select v from t.ids where k = 'c2');
set role authenticated;

-- ===== Trainer B sees none of it
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000002',false);
select t.check((select count(*) from public.client_notes) = 0, 'other trainer: no private client notes');
select t.check((select count(*) from public.session_private_notes) = 0, 'other trainer: no private session notes');
select t.expect_error($$insert into public.session_private_notes (session_id, trainer_id, body) values (t.id('s2'), private.current_trainer_id(), 'x')$$, 'other trainer notes a foreign session');
select t.expect_error($$insert into public.session_private_notes (session_id, trainer_id, body) values (t.id('s2'), (select trainer_id from public.training_sessions where id = t.id('s2')), 'x')$$, 'other trainer writes into a foreign workspace');

-- ===== Client 1
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000001',false);
select t.check((select goals from public.clients where id = t.id('c1')) = 'Run a half marathon', 'client reads shared goals');
select t.check((select health_notes from public.clients where id = t.id('c1')) = 'Knee injury 2024', 'client reads shared health notes');
select t.check((select notes from public.training_sessions where id = t.id('s1')) like 'Great squats%', 'client reads the session note meant for them');
select t.check((select count(*) from public.client_notes) = 0, 'client cannot read private client notes');
select t.check((select count(*) from public.session_private_notes) = 0, 'client cannot read private session notes');
select t.expect_error($$insert into public.client_notes (trainer_id, client_id, body) select trainer_id, id, 'x' from public.clients where id = t.id('c1')$$, 'client writes a private note');
update public.clients set goals = 'x', full_name = 'x' where id = t.id('c1');
select t.check((select goals from public.clients where id = t.id('c1')) = 'Run a half marathon', 'client cannot update the card directly');
update public.training_sessions set notes = 'x' where id = t.id('s1');
select t.check((select notes from public.training_sessions where id = t.id('s1')) like 'Great squats%', 'client cannot edit the session note');

select public.update_my_client_info(t.id('c1'), ' +420 777 ', '1991-06-02', 'Half marathon in April', '', 'Jana +420 111');
select t.check((select phone from public.clients where id = t.id('c1')) = '+420 777', 'client updates own phone (trimmed)');
select t.check((select birth_date from public.clients where id = t.id('c1')) = '1991-06-02', 'client updates own birth date');
select t.check((select health_notes from public.clients where id = t.id('c1')) is null, 'empty text is saved as empty');
select t.check((select full_name from public.clients where id = t.id('c1')) = 'Client One', 'name unchanged');
select t.expect_error($$select public.update_my_client_info(t.id('c2'), null, null, 'hijack', null, null)$$, 'client updates another client''s card');
select t.expect_error($$select public.update_my_client_info(t.id('c1'), null, current_date + 1, null, null, null)$$, 'birth date in the future');

-- Body basics: start weight, height, target weight
select public.update_my_client_info(t.id('c1'), '+420 777', '1991-06-02', 'Half marathon in April', null, 'Jana +420 111', 120, 180, 90);
select t.check((select (start_weight_kg, height_cm, target_weight_kg) = (120.0, 180.0, 90.0) from public.clients where id = t.id('c1')), 'client saves start weight, height and target weight');
select t.expect_error($$select public.update_my_client_info(t.id('c1'), null, null, null, null, null, 5, 180, 90)$$, 'start weight out of range');
select t.expect_error($$select public.update_my_client_info(t.id('c1'), null, null, null, null, null, 80, 400, 70)$$, 'height out of range');

-- ===== Client 2 sees only their own card
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000002',false);
select t.check((select count(*) from public.clients where id = t.id('c1')) = 0, 'client 2 cannot read client 1''s card');
select t.check((select goals from public.clients where id = t.id('c2')) is null, 'client 2 card untouched');

-- ===== Logged out
select set_config('request.jwt.claim.sub','',false);
select t.expect_error($$select public.update_my_client_info(t.id('c1'), null, null, null, null, null)$$, 'logged out');

-- ===== Trainer A still sees everything, and the private note goes with the session
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000001',false);
select t.check((select goals from public.clients where id = t.id('c1')) = 'Half marathon in April', 'trainer sees what the client wrote');
select t.check((select target_weight_kg from public.clients where id = t.id('c1')) = 90, 'trainer sees the client''s target weight');
select t.check((select count(*) from public.client_notes where client_id = t.id('c1')) = 1, 'trainer reads private client notes');
delete from public.session_private_notes where session_id = t.id('s1');
select t.check((select count(*) from public.session_private_notes) = 0, 'trainer clears a private session note');

reset role;
select 'PASSED: client profile and notes';
