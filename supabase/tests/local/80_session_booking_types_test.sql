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
-- balance of a client (0 when there are no entries)
create function t.bal(c uuid) returns numeric language sql stable as
  $$ select coalesce((select balance from public.client_money_balances where client_id = c), 0) $$;
grant execute on function t.bal(uuid) to authenticated;
-- live charges of a session
create function t.charges_of(s uuid) returns int language sql stable as
  $$ select count(*)::int from public.money_transactions where session_id = s and kind = 'charge' and voided_at is null $$;
grant execute on function t.charges_of(uuid) to authenticated;
-- membership a session uses now
create function t.pkg_of(s uuid) returns uuid language sql stable security definer as
  $$ select private.session_package(s) $$;
grant execute on function t.pkg_of(uuid) to authenticated;

insert into auth.users (id, email) values
 ('aaaaaaaa-0000-0000-0000-000000000001','trainerA@x'),
 ('aaaaaaaa-0000-0000-0000-000000000002','trainerB@x'),
 ('cccccccc-0000-0000-0000-000000000001','client1@x');

set role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000002',false);
insert into public.trainers (user_id, display_name) values (auth.uid(), 'Trainer B');
insert into public.clients (trainer_id, full_name) values (private.current_trainer_id(), 'B Client');
insert into t.ids select 'cb', id from public.clients where full_name = 'B Client';

select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000001',false);
insert into public.trainers (user_id, display_name) values (auth.uid(), 'Trainer A');
insert into public.clients (trainer_id, full_name) values (private.current_trainer_id(), 'Client One');
insert into public.clients (trainer_id, full_name) values (private.current_trainer_id(), 'Client Two');
insert into t.ids select 'c1', id from public.clients where full_name = 'Client One';
insert into t.ids select 'c2', id from public.clients where full_name = 'Client Two';
update public.trainers set session_price = 600, timezone = 'Europe/Prague' where id = private.current_trainer_id();

-- ---- Membership typed in place (no template)
select t.expect_error($$select public.create_client_membership(t.id('c1'), ' ', 5)$$, 'membership without a name');
select t.expect_error($$select public.create_client_membership(t.id('c1'), 'X', 0)$$, 'membership with 0 sessions');
select t.expect_error($$select public.create_client_membership(t.id('c1'), 'X', 5, '2027-02-01', '2027-01-01')$$, 'ends before it starts');
select t.expect_error($$select public.create_client_membership(t.id('cb'), 'X', 5)$$, 'other trainer''s client');
insert into t.ids select 'm1', public.create_client_membership(t.id('c1'), '2 sessions', 2, '2027-01-01', '2027-01-31', 1400, 'note');
select t.check((select sessions_left from public.client_package_balances where id = t.id('m1')) = 2, 'inline membership has its sessions');
select t.check((select template_id is null and currency = 'CZK' from public.client_packages where id = t.id('m1')), 'no template, trainer currency');
select t.check(t.bal(t.id('c1')) = 1400, 'inline membership charged its price');
insert into t.ids select 'm2', public.create_client_membership(t.id('c1'), 'Other', 5, '2027-01-01', '2027-01-20');
insert into t.ids select 'm_c2', public.create_client_membership(t.id('c2'), 'C2', 5, '2027-01-01');

-- ---- Membership session: the chosen membership is used, even if another expires first
insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at, client_package_id)
  values (private.current_trainer_id(), t.id('c1'), '2027-01-10 10:00 Europe/Prague', '2027-01-10 11:00 Europe/Prague', t.id('m1'));
insert into t.ids select 'sm', id from public.training_sessions where starts_at = '2027-01-10 10:00 Europe/Prague';
select t.expect_error($$insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at, client_package_id)
  values (private.current_trainer_id(), t.id('c1'), '2027-01-09 10:00 Europe/Prague', '2027-01-09 11:00 Europe/Prague', t.id('m_c2'))$$, 'membership of another client');
select t.expect_error($$insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at, client_package_id, price)
  values (private.current_trainer_id(), t.id('c1'), '2027-01-09 10:00 Europe/Prague', '2027-01-09 11:00 Europe/Prague', t.id('m1'), 100)$$, 'price and membership together');
select t.check(t.charges_of(t.id('sm')) = 0, 'booked membership session: no charge');
update public.training_sessions set status = 'completed' where id = t.id('sm');
select t.check(t.pkg_of(t.id('sm')) = t.id('m1'), 'chosen membership used (not the one expiring first)');
-- plain session still picks the one that expires first
insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at, status)
  values (private.current_trainer_id(), t.id('c1'), '2027-01-11 10:00 Europe/Prague', '2027-01-11 11:00 Europe/Prague', 'completed');
select t.check(t.pkg_of((select id from public.training_sessions where starts_at = '2027-01-11 10:00 Europe/Prague')) = t.id('m2'), 'plain session: expires-first rule unchanged');
-- chosen membership used up: falls back to the usual choice
update public.training_sessions set status = 'completed' where id = t.id('sm');
insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at, client_package_id, status)
  values (private.current_trainer_id(), t.id('c1'), '2027-01-12 10:00 Europe/Prague', '2027-01-12 11:00 Europe/Prague', t.id('m1'), 'completed'),
         (private.current_trainer_id(), t.id('c1'), '2027-01-13 10:00 Europe/Prague', '2027-01-13 11:00 Europe/Prague', t.id('m1'), 'completed');
select t.check(t.pkg_of((select id from public.training_sessions where starts_at = '2027-01-13 10:00 Europe/Prague')) = t.id('m2'), 'chosen membership used up: falls back');
-- moving to another client clears the chosen membership
update public.training_sessions set client_id = t.id('c2') where id = t.id('sm');
select t.check((select client_package_id is null from public.training_sessions where id = t.id('sm')), 'other client: chosen membership cleared');

-- ---- One-time session: own price, charged when booked, never uses a membership
select t.expect_error($$insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at, price)
  values (private.current_trainer_id(), t.id('c1'), '2027-01-14 10:00 Europe/Prague', '2027-01-14 11:00 Europe/Prague', -1)$$, 'negative price');
insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at, price)
  values (private.current_trainer_id(), t.id('c1'), '2027-01-14 10:00 Europe/Prague', '2027-01-14 11:00 Europe/Prague', 800);
insert into t.ids select 'so', id from public.training_sessions where starts_at = '2027-01-14 10:00 Europe/Prague';
select t.check((select amount from public.money_transactions where session_id = t.id('so') and voided_at is null) = 800, 'one-time session charged at its price when booked');
select t.check((select occurred_on from public.money_transactions where session_id = t.id('so') and voided_at is null) = '2027-01-14', 'charged on the session day');
update public.training_sessions set status = 'completed' where id = t.id('so');
select t.check(t.pkg_of(t.id('so')) is null, 'one-time session does not use a membership');
select t.check(t.charges_of(t.id('so')) = 1, 'completed: still one charge');
update public.training_sessions set price = 900 where id = t.id('so');
select t.check((select amount from public.money_transactions where session_id = t.id('so') and voided_at is null) = 900, 'price changed: charge replaced');
select t.check(t.charges_of(t.id('so')) = 1, 'one live charge after price change');
update public.training_sessions set status = 'cancelled', cancelled_by = 'trainer' where id = t.id('so');
select t.check(t.charges_of(t.id('so')) = 0, 'cancelled by trainer: charge voided');
update public.training_sessions set status = 'cancelled', cancelled_by = 'client', late_cancellation = true where id = t.id('so');
select t.check(t.charges_of(t.id('so')) = 1, 'late client cancellation: charged');
update public.training_sessions set status = 'confirmed' where id = t.id('so');
select t.check(t.charges_of(t.id('so')) = 1, 'back to confirmed: charged');
-- price 0: free one-time session, no charge, still no membership
insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at, price, status)
  values (private.current_trainer_id(), t.id('c1'), '2027-01-15 10:00 Europe/Prague', '2027-01-15 11:00 Europe/Prague', 0, 'completed');
select t.check(t.charges_of((select id from public.training_sessions where starts_at = '2027-01-15 10:00 Europe/Prague')) = 0, 'free one-time: no charge');
select t.check(t.pkg_of((select id from public.training_sessions where starts_at = '2027-01-15 10:00 Europe/Prague')) is null, 'free one-time: no membership');
-- paying it up front marks the charge paid
select public.record_client_payment(t.id('c1'), (select balance from public.client_money_balances where client_id = t.id('c1')));
select t.check((select state from public.money_charge_status where session_id = t.id('so')) = 'paid', 'paid one-time session');

-- ---- book_session: all or nothing
select t.expect_error($$select public.book_session(t.id('c2'), '2027-03-01 10:00 Europe/Prague', '2027-03-01 11:00 Europe/Prague', null, null, null, null,
  '{"name":"Ten","session_count":10,"purchased_on":"2027-03-01","expires_on":"2027-02-01","price":5000}', 'cash')$$, 'bad new membership');
select t.check((select count(*) from public.client_packages where name = 'Ten') = 0, 'nothing left behind');
-- overlap with the one-time session: membership not created either
select t.expect_error($$select public.book_session(t.id('c2'), '2027-01-14 10:30 Europe/Prague', '2027-01-14 11:30 Europe/Prague', null, null, null, null,
  '{"name":"Ten","session_count":10,"price":5000}', 'cash')$$, 'overlapping time');
select t.check((select count(*) from public.client_packages where name = 'Ten') = 0, 'overlap: no membership left behind');
select t.expect_error($$select public.book_session(t.id('c2'), '2027-03-01 10:00 Europe/Prague', '2027-03-01 11:00 Europe/Prague', null, null, 100, t.id('m_c2'))$$, 'price and membership');
select t.expect_error($$select public.book_session(t.id('c2'), '2027-03-01 10:00 Europe/Prague', '2027-03-01 11:00 Europe/Prague', null, null, null, t.id('m1'))$$, 'membership of another client');
insert into t.ids select 'bk1', public.book_session(t.id('c2'), '2027-03-01 10:00 Europe/Prague', '2027-03-01 11:00 Europe/Prague', ' Gym ', null, null, null,
  '{"name":"Ten","session_count":10,"purchased_on":"2027-03-01","expires_on":"2027-03-31","price":5000}', 'bank_transfer', 'Ten');
select t.check((select client_package_id from public.training_sessions where id = t.id('bk1')) = (select id from public.client_packages where name = 'Ten'), 'session booked on the new membership');
select t.check((select location from public.training_sessions where id = t.id('bk1')) = 'Gym', 'location trimmed');
select t.check((select state from public.money_charge_status where client_package_id = (select id from public.client_packages where name = 'Ten')) = 'paid', 'new membership paid');
select t.check((select method from public.money_transactions where kind = 'payment' and note = 'Ten') = 'bank_transfer', 'payment method kept');
insert into t.ids select 'bk2', public.book_session(t.id('c2'), '2027-03-02 10:00 Europe/Prague', '2027-03-02 11:00 Europe/Prague', null, null, 750, null, null, null);
select t.check(t.charges_of(t.id('bk2')) = 1, 'one-time booked: charged');
select t.check((select state from public.money_charge_status where session_id = t.id('bk2')) = 'unpaid', 'one-time not paid');
insert into t.ids select 'bk3', public.book_session(t.id('c2'), '2027-03-03 10:00 Europe/Prague', '2027-03-03 11:00 Europe/Prague', null, null, 750, null, null, 'card');
select t.check(t.bal(t.id('c2')) = 750, 'one-time paid now: payment recorded');
select t.check((select state from public.money_charge_status where session_id = t.id('bk2')) = 'paid', 'payments pay the oldest charge first');
insert into t.ids select 'bk4', public.book_session(t.id('c2'), '2027-03-04 10:00 Europe/Prague', '2027-03-04 11:00 Europe/Prague', null, null, null, t.id('m_c2'), null, 'cash');
select t.check((select client_package_id from public.training_sessions where id = t.id('bk4')) = t.id('m_c2'), 'booked on an existing membership');
select t.check((select count(*) from public.money_transactions where kind = 'payment' and client_id = t.id('c2')) = 2, 'existing membership: no payment recorded');
update public.clients set status = 'inactive' where id = t.id('c2');
select t.expect_error($$select public.book_session(t.id('c2'), '2027-03-05 10:00 Europe/Prague', '2027-03-05 11:00 Europe/Prague')$$, 'inactive client');

-- ---- Another trainer cannot see or change it
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000002',false);
update public.training_sessions set price = 1 where id = t.id('so');
select t.check((select count(*) from public.training_sessions where id = t.id('so')) = 0, 'other trainer cannot see it');

reset role;
select t.check((select price from public.training_sessions where id = t.id('so')) = 900, 'other trainer''s update changed nothing');
select 'SESSION BOOKING TYPE TESTS PASSED';
