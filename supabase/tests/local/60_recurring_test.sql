\set ON_ERROR_STOP 1
\set QUIET 1
-- Runs on a fresh database after all migrations (see run.sh).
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
-- Monday two weeks from now (week 0 of the tests), and day n after it
create function t.m(n int default 0) returns date language sql stable as
  $$ select (date_trunc('week', current_date)::date + 14 + n) $$;
grant execute on function t.m(int) to authenticated;
create function t.at(d date, tm time) returns timestamptz language sql stable as
  $$ select (d + tm) at time zone 'Europe/Prague' $$;
grant execute on function t.at(date, time) to authenticated;
-- series sessions (not cancelled) of a series
create function t.live(s uuid) returns int language sql stable as
  $$ select count(*)::int from public.training_sessions where series_id = s and status <> 'cancelled' $$;
grant execute on function t.live(uuid) to authenticated;

insert into auth.users (id, email) values
 ('aaaaaaaa-0000-0000-0000-000000000001','trainerA@x'),
 ('aaaaaaaa-0000-0000-0000-000000000002','trainerB@x'),
 ('cccccccc-0000-0000-0000-000000000001','client1@x');

set role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000002',false);
insert into public.trainers (user_id, display_name) values (auth.uid(), 'Trainer B');

select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000001',false);
insert into public.trainers (user_id, display_name, max_booking_horizon_days) values (auth.uid(), 'Trainer A', 30);
insert into public.clients (trainer_id, full_name) values (private.current_trainer_id(), 'Client One');
insert into public.clients (trainer_id, full_name) values (private.current_trainer_id(), 'Client Two');
insert into t.ids select 'c1', id from public.clients where full_name = 'Client One';
insert into t.ids select 'trA', private.current_trainer_id();
insert into t.ids select 'c2', id from public.clients where full_name = 'Client Two';

-- Time off on Monday of week 2; client Two booked on Monday of week 3 at 18:30;
-- a one-off session of client One already sits at the slot in week 4.
insert into public.blocked_periods (trainer_id, starts_at, ends_at)
  values (private.current_trainer_id(), t.at(t.m(14), '00:00'), t.at(t.m(15), '00:00'));
insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at)
  values (private.current_trainer_id(), t.id('c2'), t.at(t.m(21), '18:30'), t.at(t.m(21), '19:30'));
insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at, notes)
  values (private.current_trainer_id(), t.id('c1'), t.at(t.m(28), '18:00'), t.at(t.m(28), '19:00'), 'one-off');
insert into t.ids select 'oneoff', id from public.training_sessions where notes = 'one-off';

-- ===== Create: every Monday 18:00, 60 min, from week 0
select t.expect_error($$select public.create_series(t.id('c1'), t.m(0), '18:00', 5)$$, 'too short');
select t.expect_error($$select public.create_series(t.id('c1'), t.m(0), '18:00', 60, 9)$$, 'interval out of range');
insert into t.ids select 'ser', (public.create_series(t.id('c1'), t.m(0), '18:00', 60, 1, null, 'Gym', 'Bring water') ->> 'id')::uuid;
select t.expect_error($$insert into public.session_series (trainer_id, client_id, weekday, start_time, duration_minutes, starts_on) values (private.current_trainer_id(), t.id('c1'), 1, '10:00', 60, t.m(0))$$, 'trainer writes series directly');

-- Window: 8 weeks (56 days > 30-day booking horizon) from today; week 0 starts in 14 days at most
select t.check((select generated_until from public.session_series where id = t.id('ser'))
               = ((now() at time zone 'Europe/Prague')::date + 56), 'window is 8 weeks ahead');
select t.check(exists (select 1 from public.training_sessions where series_id = t.id('ser') and series_date = t.m(0)
                       and starts_at = t.at(t.m(0), '18:00') and ends_at = t.at(t.m(0), '19:00')
                       and location = 'Gym' and notes = 'Bring water' and status = 'confirmed'), 'week 0 session created at local time');
select t.check((select kind || '/' || reason from public.session_series_exceptions where series_id = t.id('ser') and series_date = t.m(14)) = 'conflict/time_off', 'time off -> conflict');
select t.check((select kind || '/' || reason from public.session_series_exceptions where series_id = t.id('ser') and series_date = t.m(21)) = 'conflict/overlap', 'other client -> conflict');
select t.check((select series_id from public.training_sessions where id = t.id('oneoff')) = t.id('ser')
               and (select series_date from public.training_sessions where id = t.id('oneoff')) = t.m(28), 'one-off at the same time adopted');
select t.check((select count(*) from public.training_sessions where client_id = t.id('c1') and starts_at = t.at(t.m(28), '18:00')) = 1, 'no double booking on adopted date');
select t.check((select count(*) from public.package_transactions) = 0, 'generation never deducts a membership');

-- Top-up again does not duplicate
select public.top_up_series();
reset role; update public.session_series set generated_until = null where id = t.id('ser'); set role authenticated;
select public.top_up_series();
select t.check((select count(*) from public.training_sessions where series_id = t.id('ser') and series_date = t.m(0)) = 1, 'top-up is idempotent');

-- ===== Conflicts: skip one, place the other elsewhere
select public.skip_series_date(t.id('ser'), t.m(14));
select t.check((select kind from public.session_series_exceptions where series_id = t.id('ser') and series_date = t.m(14)) = 'skipped', 'conflict skipped');
select t.check(public.retry_series_date(t.id('ser'), t.m(21)) = 'conflict', 'retry still conflicts');
select public.place_series_date(t.id('ser'), t.m(21), t.at(t.m(22), '18:00'), 60);
select t.check((select series_detached from public.training_sessions where series_id = t.id('ser') and series_date = t.m(21)), 'placed elsewhere = detached');
select t.check(not exists (select 1 from public.session_series_exceptions where series_id = t.id('ser') and series_date = t.m(21)), 'conflict resolved');
reset role; update public.session_series set generated_until = null where id = t.id('ser'); set role authenticated;
select public.top_up_series();
select t.check(not exists (select 1 from public.training_sessions where series_id = t.id('ser') and series_date = t.m(14)), 'skipped date stays empty after top-up');

-- ===== This session: moving one session by itself detaches it
update public.training_sessions set starts_at = t.at(t.m(7), '19:00'), ends_at = t.at(t.m(7), '20:00')
 where series_id = t.id('ser') and series_date = t.m(7);
select t.check((select series_detached from public.training_sessions where series_id = t.id('ser') and series_date = t.m(7)), 'hand-moved session detached');
-- notes-only change does not detach
update public.training_sessions set notes = 'Custom note' where series_id = t.id('ser') and series_date = t.m(35);
select t.check(not (select series_detached from public.training_sessions where series_id = t.id('ser') and series_date = t.m(35)), 'note change keeps it in the series');
-- client cancels one in time
update public.training_sessions set status = 'cancelled', cancelled_by = 'client' where series_id = t.id('ser') and series_date = t.m(42);

-- ===== This and following, from week 0: Tuesday 17:00, 45 min
insert into t.ids select 'ser2', (public.change_series(t.id('ser'), t.m(0), 1, '17:00', 45, 'Park', 'Bring water') ->> 'id')::uuid;
select t.check((select ends_on from public.session_series where id = t.id('ser')) = t.m(-1), 'old series ends the day before');
select t.check((select weekday = 2 and starts_on = t.m(1) and previous_series_id = t.id('ser')
                  from public.session_series where id = t.id('ser2')), 'new series on Tuesday');
select t.check(exists (select 1 from public.training_sessions where series_id = t.id('ser2') and series_date = t.m(1)
                       and starts_at = t.at(t.m(1), '17:00') and ends_at = t.at(t.m(1), '17:45') and location = 'Park'), 'untouched session moved in place');
select t.check((select series_id from public.training_sessions where id = t.id('oneoff')) = t.id('ser2'), 'adopted session moved too (same id)');
select t.check((select notes from public.training_sessions where series_id = t.id('ser2') and series_date = t.m(36)) = 'Custom note', 'own note kept');
select t.check((select starts_at from public.training_sessions where series_id = t.id('ser') and series_date = t.m(7)) = t.at(t.m(7), '19:00'), 'hand-moved session kept');
select t.check(not exists (select 1 from public.training_sessions where series_id = t.id('ser2') and series_date in (t.m(8), t.m(15), t.m(22), t.m(43))),
               'new series skips dates kept by hand, skipped or cancelled');
select t.check((select count(*) from public.training_sessions where client_id = t.id('c1') and status = 'confirmed'
                 and (starts_at at time zone 'Europe/Prague')::date between t.m(7) and t.m(13)) = 1, 'no duplicate in the hand-moved week');
select t.check(not exists (select 1 from public.session_series_exceptions where series_id = t.id('ser')), 'old exceptions cleared');

-- ===== Client move request approved on a series session -> detached
update public.trainers set booking_mode = 'automatic' where id = private.current_trainer_id();
insert into public.availability_rules (trainer_id, weekday, start_time, end_time)
  select private.current_trainer_id(), d, '08:00', '20:00' from generate_series(1, 7) d;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000001',false);
update public.trainers set max_booking_horizon_days = 60 where id = private.current_trainer_id();
insert into t.ids select 'cs29', id from public.training_sessions where series_id = t.id('ser2') and series_date = t.m(29);
reset role;
update public.clients set user_id = 'cccccccc-0000-0000-0000-000000000001' where id = t.id('c1');
set role authenticated;
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000001',false);
select t.check((select count(*) from public.session_series) = 2, 'client sees own series');
select t.check((select count(*) from public.session_series_exceptions) = 0, 'client sees no exceptions');
select public.top_up_series((select trainer_id from public.clients where id = t.id('c1')));
insert into t.ids select 'req', public.request_session_change(t.id('cs29'), t.at(t.m(30), '10:00'));
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000001',false);
select public.approve_booking_request(t.id('req'));
select t.check((select series_detached and series_date = t.m(29) from public.training_sessions where id = t.id('cs29')), 'approved move detaches');

-- ===== End the series from week 6: untouched future cancelled by trainer, hand-changed kept
select t.check(public.end_series(t.id('ser2'), t.m(36)) >= 1, 'end series cancels future sessions');
select t.check(not exists (select 1 from public.training_sessions where series_id = t.id('ser2') and series_date >= t.m(36)
                           and status = 'confirmed' and not series_detached), 'no untouched sessions left');
select t.check((select bool_and(cancelled_by = 'trainer') from public.training_sessions where series_id = t.id('ser2') and series_date >= t.m(36)), 'cancelled by trainer');
select t.check((select ends_on = t.m(35) and ended_at is not null from public.session_series where id = t.id('ser2')), 'series end date set');
select t.check(exists (select 1 from public.training_sessions where id = t.id('cs29') and status = 'confirmed'), 'earlier sessions stay');
reset role; update public.session_series set generated_until = null where id = t.id('ser2'); set role authenticated;
select public.top_up_series();
select t.check(not exists (select 1 from public.training_sessions where series_id = t.id('ser2') and series_date > t.m(35) and status = 'confirmed'), 'ended series does not refill');

-- ===== Time off over existing sessions
insert into t.ids select 'ser3', (public.create_series(t.id('c2'), t.m(4), '07:00', 60) ->> 'id')::uuid;
insert into public.blocked_periods (trainer_id, starts_at, ends_at)
  values (private.current_trainer_id(), t.at(t.m(4), '00:00'), t.at(t.m(12), '00:00'));
select t.check(public.cancel_sessions_in_time_off((select id from public.blocked_periods where starts_at = t.at(t.m(4), '00:00'))) >= 1, 'sessions in time off cancelled');
select t.check((select status from public.training_sessions where series_id = t.id('ser3') and series_date = t.m(4)) = 'cancelled', 'series session in time off cancelled');

-- ===== Every other week
insert into t.ids select 'ser4', (public.create_series(t.id('c2'), t.m(5), '07:00', 60, 2) ->> 'id')::uuid;
select t.check((select bool_and((series_date - t.m(5)) % 14 = 0) from public.training_sessions where series_id = t.id('ser4')), 'every other week');

-- ===== Calendar feeds
select t.check(length(public.reset_calendar_feed()) >= 32, 'trainer feed token');
select t.check((public.calendar_feed((select token from public.calendar_feeds where client_id is null)) ->> 'kind') = 'trainer', 'trainer feed readable');
select t.check(jsonb_array_length(public.calendar_feed((select token from public.calendar_feeds where client_id is null)) -> 'events') > 5, 'trainer feed has sessions');
select t.expect_error($$select public.reset_calendar_feed(t.id('c1'))$$, 'trainer makes a client feed for someone else');

select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000001',false);
select t.check(length(public.reset_calendar_feed(t.id('c1'))) >= 32, 'client feed token');
select t.check((select count(*) from public.calendar_feeds) = 1, 'client sees only own feed');
reset role;
select token as ctok from public.calendar_feeds where client_id is not null \gset
set role anon;
select t.check(public.calendar_feed('nope') is null, 'unknown token: nothing');
select t.check((select (f ->> 'kind') = 'client' and (f -> 'events' -> 0 ->> 'title') = 'Trainer A'
                  from (select public.calendar_feed(:'ctok') f) x), 'client feed readable without login');
select t.expect_error($$select * from public.calendar_feeds$$, 'anon reads feed table');
select t.expect_error($$select public.top_up_series()$$, 'anon top-up');
reset role;
set role authenticated;

-- ===== Isolation
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000002',false);
select t.check((select count(*) from public.session_series) = 0, 'B sees no A series');
select t.expect_error($$select public.end_series(t.id('ser'), current_date)$$, 'B ends A series');
select t.expect_error($$select public.create_series(t.id('c1'), t.m(0), '10:00', 60)$$, 'B creates series for A client');
select t.expect_error($$select public.top_up_series(t.id('trA'))$$, 'B tops up A');
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000001',false);
select t.expect_error($$select public.end_series(t.id('ser2'), current_date)$$, 'client ends series');

\echo RECURRING TESTS PASSED
