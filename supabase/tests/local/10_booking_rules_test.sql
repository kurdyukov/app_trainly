\set ON_ERROR_STOP 1
\set QUIET 1
-- helpers (as postgres)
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
create table t.ids (k text primary key, v text);
grant all on t.ids to authenticated;

insert into auth.users (id, email, raw_user_meta_data) values
 ('aaaaaaaa-0000-0000-0000-000000000001','trainerA@x','{"full_name":"Trainer A"}'),
 ('aaaaaaaa-0000-0000-0000-000000000002','trainerB@x','{}'),
 ('cccccccc-0000-0000-0000-000000000001','client1@x','{}'),
 ('cccccccc-0000-0000-0000-000000000002','client2@x','{}');
select t.check((select count(*) from public.profiles)=4, 'profiles auto-created on sign-up');

-- ===== Trainer A sets up workspace
set role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000001',false);
insert into public.trainers (user_id, display_name, max_booking_horizon_days, min_booking_notice_minutes)
  values (auth.uid(), 'Trainer A', 365, 0);
select t.expect_error($$insert into public.trainers (user_id, display_name) values ('aaaaaaaa-0000-0000-0000-000000000002','fake')$$, 'create workspace for someone else');
insert into public.availability_rules (trainer_id, weekday, start_time, end_time)
  select private.current_trainer_id(), d, '08:00', '20:00' from generate_series(1,7) d;
insert into public.clients (trainer_id, full_name, email) values (private.current_trainer_id(), 'Client One', 'client1@x');
insert into public.clients (trainer_id, full_name, email) values (private.current_trainer_id(), 'Client Two', 'client2@x');
select t.expect_error($$update public.clients set user_id = 'cccccccc-0000-0000-0000-000000000001'$$, 'trainer links arbitrary account to card');
insert into t.ids select 'inv1', public.create_client_invite((select id from public.clients where full_name='Client One'));
insert into t.ids select 'inv2', public.create_client_invite((select id from public.clients where full_name='Client Two'));
insert into t.ids select 'trainerA', private.current_trainer_id()::text;

-- ===== Trainer B
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000002',false);
insert into public.trainers (user_id, display_name) values (auth.uid(), 'Trainer B');
select t.check((select count(*) from public.clients)=0, 'trainer B sees none of A''s clients');
select t.check((select count(*) from public.availability_rules)=0, 'trainer B sees none of A''s hours');
select t.expect_error($$select public.create_client_invite((select id::uuid from (select v as id from t.ids where k='trainerA') x))$$, 'B invites into A''s workspace');

-- ===== Clients accept invites
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000001',false);
select t.expect_error($$select public.accept_client_invite('wrong-token')$$, 'bad invite token');
select public.accept_client_invite((select v from t.ids where k='inv1'));
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000002',false);
select t.expect_error($$select public.accept_client_invite((select v from t.ids where k='inv1'))$$, 'reuse of an accepted invite');
select public.accept_client_invite((select v from t.ids where k='inv2'));

-- ===== Client 1 books (manual mode)
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000001',false);
select t.check((select count(*) from public.trainers)=1, 'client sees only their trainer');
select t.check((select count(*) from public.clients)=1, 'client sees only own card');
select t.check((select count(*) from public.availability_rules)=0, 'client cannot read raw working hours');
select t.check((select count(*) from public.get_available_slots((select v::uuid from t.ids where k='trainerA'), date '2027-01-11', date '2027-01-11'))=23, '23 one-hour slots (08:00 to 19:00 starts, every 30 min) on a free day');
select t.expect_error($$select * from public.get_available_slots('00000000-0000-0000-0000-000000000000', date '2027-01-11', date '2027-01-11')$$, 'slots of a trainer you are not a client of');
select t.check((select public.request_booking((select v::uuid from t.ids where k='trainerA'), '2027-01-11 10:00 Europe/Prague') ->> 'type') = 'request', 'manual mode creates a pending request');
select t.check((select expires_at - created_at from public.booking_requests) = interval '24 hours', 'hold lasts 24 hours');
select t.expect_error($$insert into public.booking_requests (trainer_id, client_id, kind, requested_starts_at, requested_ends_at, expires_at) select trainer_id, id, 'new', now(), now()+interval '1h', now()+interval '1h' from public.clients$$, 'client writes request table directly');
select t.expect_error($$insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at) select trainer_id, id, now(), now()+interval '1h' from public.clients$$, 'client creates session directly');

-- ===== Client 2 tries the same / overlapping time
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000002',false);
select t.expect_error($$select public.request_booking((select v::uuid from t.ids where k='trainerA'), '2027-01-11 10:30 Europe/Prague')$$, 'overlapping held slot');
select t.check((select count(*) from public.booking_requests)=0, 'client 2 cannot see client 1''s request');
select t.check(not exists (select 1 from public.get_available_slots((select v::uuid from t.ids where k='trainerA'), date '2027-01-11', date '2027-01-11') where starts_at in ('2027-01-11 10:00 Europe/Prague','2027-01-11 09:30 Europe/Prague','2027-01-11 10:30 Europe/Prague')), 'held times hidden from other clients');

-- ===== Trainer A
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000001',false);
select t.expect_error($$insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at) select trainer_id, id, '2027-01-11 10:30 Europe/Prague', '2027-01-11 11:30 Europe/Prague' from public.clients where full_name='Client Two'$$, 'trainer places session on a held slot');
select t.check(public.approve_booking_request((select id from public.booking_requests)) is not null, 'trainer approves request');
select t.check((select count(*) from public.training_sessions where status='confirmed')=1, 'session created');
select t.expect_error($$insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at) select trainer_id, id, '2027-01-11 10:30 Europe/Prague', '2027-01-11 11:30 Europe/Prague' from public.clients where full_name='Client Two'$$, 'double booking of a confirmed session');
insert into public.blocked_periods (trainer_id, starts_at, ends_at, reason) values (private.current_trainer_id(), '2027-01-11 14:00 Europe/Prague', '2027-01-11 16:00 Europe/Prague', 'Dentist');

-- ===== Client 1 asks to move session 30 min later (overlaps itself)
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000001',false);
select t.expect_error($$select public.request_session_change((select id from public.training_sessions), '2027-01-11 14:30 Europe/Prague')$$, 'move into blocked period');
select public.request_session_change((select id from public.training_sessions), '2027-01-11 10:30 Europe/Prague');
select t.expect_error($$select public.request_session_change((select id from public.training_sessions), '2027-01-11 12:00 Europe/Prague')$$, 'second pending change for the same session');
select t.check((select starts_at from public.training_sessions) = '2027-01-11 10:00 Europe/Prague', 'original session unchanged while change pending');

select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000002',false);
select t.check((select count(*) from public.training_sessions)=0, 'client 2 cannot see client 1''s session');
select t.expect_error($$select public.request_booking((select v::uuid from t.ids where k='trainerA'), '2027-01-11 11:00 Europe/Prague')$$, 'slot held by change request');

select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000001',false);
select public.approve_booking_request((select id from public.booking_requests where kind='change'));
select t.check((select starts_at from public.training_sessions) = '2027-01-11 10:30 Europe/Prague', 'session moved after approval');
select t.check((select original_starts_at from public.booking_requests where kind='change') = '2027-01-11 10:00 Europe/Prague', 'original time kept on the request');

-- ===== Automatic mode with buffer
update public.trainers set booking_mode='automatic', buffer_minutes=15;
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000002',false);
select t.expect_error($$select public.request_booking((select v::uuid from t.ids where k='trainerA'), '2027-01-11 11:30 Europe/Prague')$$, 'inside buffer after a session');
select t.check((select public.request_booking((select v::uuid from t.ids where k='trainerA'), '2027-01-11 12:00 Europe/Prague') ->> 'type')='session', 'automatic mode confirms immediately');
select t.check((select count(*) from public.training_sessions)=1, 'client 2 sees exactly their one session');

-- ===== Expiry releases slot
reset role;
update public.trainers set booking_mode='manual';
set role authenticated;
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000001',false);
select public.request_booking((select v::uuid from t.ids where k='trainerA'), '2027-01-12 09:00 Europe/Prague');
reset role;
update public.booking_requests set expires_at = now() - interval '1 minute', created_at = now() - interval '25 hours' where requested_starts_at = '2027-01-12 09:00 Europe/Prague';
set role authenticated;
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000002',false);
select public.request_booking((select v::uuid from t.ids where k='trainerA'), '2027-01-12 09:00 Europe/Prague');
reset role;
select t.check((select status from public.booking_requests where client_id=(select id from public.clients where full_name='Client One') and requested_starts_at='2027-01-12 09:00 Europe/Prague')='expired', 'stale hold expired and slot rebooked');

-- ===== Withdraw + cancel closes change request
set role authenticated;
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000002',false);
select public.withdraw_booking_request((select id from public.booking_requests where status='pending'));
select public.request_session_change((select id from public.training_sessions), '2027-01-13 09:00 Europe/Prague');
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000001',false);
update public.training_sessions set status='cancelled', cancellation_reason='Sick' where client_id=(select id from public.clients where full_name='Client Two');
select t.check((select status from public.booking_requests where kind='change' and client_id=(select id from public.clients where full_name='Client Two'))='rejected', 'cancelling a session closes its change request');
select t.check((select cancelled_at is not null and cancelled_by='trainer' from public.training_sessions where status='cancelled'), 'cancellation stamped');
select t.expect_error($$delete from public.training_sessions$$, 'trainer deletes session history');

-- ===== DST: 2027-03-28 clocks go forward in Prague
select t.check((select min(starts_at) from public.get_available_slots(private.current_trainer_id(), date '2027-03-28', date '2027-03-28')) = '2027-03-28 06:00+00', 'DST day: 08:00 Prague = 06:00 UTC');
select t.check((select min(starts_at) from public.get_available_slots(private.current_trainer_id(), date '2027-03-27', date '2027-03-27')) = '2027-03-27 07:00+00', 'day before DST: 08:00 Prague = 07:00 UTC');

-- ===== anon
reset role;
set role anon;
select t.expect_error($$select * from public.clients$$, 'logged-out read');
select t.expect_error($$select * from public.get_available_slots('00000000-0000-0000-0000-000000000000', current_date, current_date)$$, 'logged-out slots');
reset role;
\echo ALL TESTS PASSED
