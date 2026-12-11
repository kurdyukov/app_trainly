\set ON_ERROR_STOP 1
\set QUIET 1
-- Runs on a fresh database after all migrations (see run.sh).
-- The trainer moves sessions directly; the client gets an in-app notice.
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
-- Monday two weeks from now, and day n after it
create function t.m(n int default 0) returns date language sql stable as
  $$ select (date_trunc('week', current_date)::date + 14 + n) $$;
grant execute on function t.m(int) to authenticated;
create function t.at(d date, tm time) returns timestamptz language sql stable as
  $$ select (d + tm) at time zone 'Europe/Prague' $$;
grant execute on function t.at(date, time) to authenticated;
-- unread notices of a session (read through the table owner, no RLS)
create function t.open_of(s uuid) returns int language sql stable security definer as
  $$ select count(*)::int from public.client_notifications where session_id = s and read_at is null $$;
grant execute on function t.open_of(uuid) to authenticated;
create function t.move(s uuid, d date, a time, b time) returns void language sql as
  $$ update public.training_sessions set starts_at = t.at(d, a), ends_at = t.at(d, b) where id = s $$;
grant execute on function t.move(uuid, date, time, time) to authenticated;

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
insert into public.clients (trainer_id, full_name) values (private.current_trainer_id(), 'Client Two');
insert into t.ids select 'c1', id from public.clients where full_name = 'Client One';
insert into t.ids select 'c2', id from public.clients where full_name = 'Client Two';
insert into public.availability_rules (trainer_id, weekday, start_time, end_time)
  select private.current_trainer_id(), d, '07:00', '21:00' from generate_series(1, 7) d;
insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at, notes)
  values (private.current_trainer_id(), t.id('c1'), t.at(t.m(1), '10:00'), t.at(t.m(1), '11:00'), 's1'),
         (private.current_trainer_id(), t.id('c2'), t.at(t.m(2), '10:00'), t.at(t.m(2), '11:00'), 's2'),
         (private.current_trainer_id(), t.id('c1'), now() - interval '3 days', now() - interval '3 days' + interval '1 hour', 'past');
insert into t.ids select notes, id from public.training_sessions where notes in ('s1', 's2', 'past');

-- Client One accepts the invite (has a login); Client Two has none.
reset role;
update public.clients set user_id = 'cccccccc-0000-0000-0000-000000000001' where id = t.id('c1');
set role authenticated;

-- ===== The trainer moves a session directly
select t.move(t.id('s1'), t.m(1), '12:00', '13:00');
select t.check((select status from public.training_sessions where id = t.id('s1')) = 'confirmed'
               and (select starts_at from public.training_sessions where id = t.id('s1')) = t.at(t.m(1), '12:00'), 'trainer moves without approval');
select t.check(t.open_of(t.id('s1')) = 1, 'move -> one notice');
select t.check(exists (select 1 from public.client_notifications where session_id = t.id('s1')
               and old_starts_at = t.at(t.m(1), '10:00') and new_starts_at = t.at(t.m(1), '12:00')
               and new_ends_at = t.at(t.m(1), '13:00') and series_id is null), 'notice has old and new time');
select t.expect_error($$insert into public.client_notifications (trainer_id, client_id, session_id, old_starts_at, old_ends_at, new_starts_at, new_ends_at) values (private.current_trainer_id(), t.id('c1'), t.id('s1'), now(), now(), now(), now())$$, 'trainer writes notices directly');

-- Moved again before the client looked: still one notice, original -> latest
select t.move(t.id('s1'), t.m(3), '15:00', '16:30');
select t.check(t.open_of(t.id('s1')) = 1, 'second move keeps one notice');
select t.check(exists (select 1 from public.client_notifications where session_id = t.id('s1')
               and old_starts_at = t.at(t.m(1), '10:00') and new_starts_at = t.at(t.m(3), '15:00')
               and new_ends_at = t.at(t.m(3), '16:30')), 'notice goes from original to latest time');
-- Moved back (Undo): no notice
select t.move(t.id('s1'), t.m(1), '10:00', '11:00');
select t.check(t.open_of(t.id('s1')) = 0, 'moved back -> notice removed');
-- Other edits do not notify
update public.training_sessions set location = 'Park', notes = 's1' where id = t.id('s1');
select t.check(t.open_of(t.id('s1')) = 0, 'location change alone -> no notice');
-- Length change notifies
select t.move(t.id('s1'), t.m(1), '10:00', '11:30');
select t.check(t.open_of(t.id('s1')) = 1, 'length change -> notice');
-- No login: no notice. Past: no notice.
select t.move(t.id('s2'), t.m(2), '12:00', '13:00');
select t.check(t.open_of(t.id('s2')) = 0, 'client without login -> no notice');
update public.training_sessions set starts_at = starts_at + interval '30 minutes', ends_at = ends_at + interval '30 minutes' where id = t.id('past');
select t.check(t.open_of(t.id('past')) = 0, 'past session -> no notice');

-- ===== Client side
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000001',false);
select t.check((select count(*) from public.client_notifications) = 1, 'client sees own notice');
select t.expect_error($$update public.client_notifications set read_at = now()$$, 'client updates notices directly');
select t.check(public.mark_notifications_read() = 1, 'client marks notice read');
select t.check(t.open_of(t.id('s1')) = 0, 'read notice is not open');
-- Client asks to move; trainer approves: no "moved by trainer" notice
insert into t.ids select 'req1', public.request_session_change(t.id('s1'), t.at(t.m(4), '09:00'));
select t.check(t.id('req1') is not null, 'client asks to move');
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000002',false);
select t.check((select count(*) from public.client_notifications) = 0, 'other trainer sees nothing');
select t.check(public.mark_notifications_read() = 0, 'other trainer marks nothing');
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000001',false);
select public.approve_booking_request((select id from public.booking_requests where session_id = t.id('s1') and status = 'pending'));
select t.check((select starts_at from public.training_sessions where id = t.id('s1')) = t.at(t.m(4), '09:00'), 'approved move applied');
select t.check(t.open_of(t.id('s1')) = 0, 'approved client request -> no notice');

-- Client asks to move; the trainer moves it elsewhere: request closed, notice written
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000001',false);
select public.request_session_change(t.id('s1'), t.at(t.m(5), '09:00'));
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000001',false);
select t.move(t.id('s1'), t.m(4), '17:00', '18:00');
select t.check((select status from public.booking_requests where session_id = t.id('s1') order by created_at desc limit 1) = 'rejected', 'pending move request closed');
select t.check(t.open_of(t.id('s1')) = 1, 'trainer move after request -> notice');
-- Cancelled sessions do not notify
update public.training_sessions set status = 'cancelled' where id = t.id('s1');
select t.check(t.open_of(t.id('s1')) = 1, 'cancel leaves existing notice (app hides it)');

-- ===== Permanent session: "This and following"
insert into t.ids select 'ser', (public.create_series(t.id('c1'), t.m(7), '08:00', 60) ->> 'id')::uuid;
select t.check((select count(*) from public.client_notifications where series_id is not null) = 0, 'creating a series -> no notices');
insert into t.ids select 'ser2', (public.change_series(t.id('ser'), t.m(14), 1, '09:00', 60) ->> 'id')::uuid;
select t.check((select count(*) from public.client_notifications where series_id = t.id('ser2')) =
               (select count(*) from public.training_sessions where series_id = t.id('ser2') and status = 'confirmed' and starts_at > now()), 'one notice per moved session');
select t.check((select count(*) from public.client_notifications where series_id = t.id('ser2')) >= 3, 'several sessions moved');
select t.check((select count(distinct created_at) from public.client_notifications where series_id = t.id('ser2')) = 1, 'series notices share one moment (shown as one)');
select t.check(not exists (select 1 from public.client_notifications n join public.training_sessions s on s.id = n.session_id
               where s.series_id = t.id('ser') ), 'earlier dates not touched');

select 'SESSION MOVED TESTS PASSED';
