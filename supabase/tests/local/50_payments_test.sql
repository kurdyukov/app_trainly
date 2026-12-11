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
insert into public.package_templates (trainer_id, name, session_count, validity_days, price)
  values (private.current_trainer_id(), 'Starter', 2, 60, 2500);
insert into public.package_templates (trainer_id, name, session_count, validity_days)
  values (private.current_trainer_id(), 'Free', 1, 60);
insert into t.ids select 'starter', id from public.package_templates where name = 'Starter';
insert into t.ids select 'free', id from public.package_templates where name = 'Free';

-- ---- Membership sale charges its price
insert into t.ids select 'p1', public.assign_client_package(t.id('c1'), t.id('starter'), '2027-01-01');
select t.check(t.bal(t.id('c1')) = 2500, 'membership sale charges its price');
select t.check((select source from public.money_transactions where client_package_id = t.id('p1')) = 'membership', 'charge linked to the membership');
insert into t.ids select 'p_free', public.assign_client_package(t.id('c1'), t.id('free'), '2027-06-01');
select t.check((select count(*) from public.money_transactions where client_package_id = t.id('p_free')) = 0, 'membership without price: no charge');
insert into t.ids select 'p_disc', public.assign_client_package(t.id('c2'), t.id('starter'), '2027-01-01', null, null, 0);
select t.check(t.bal(t.id('c2')) = 0, 'price overridden to 0: no charge');

-- ---- Payments
select t.expect_error($$select public.record_client_payment(t.id('c1'), 0)$$, 'zero payment');
select t.expect_error($$select public.record_client_payment(t.id('c1'), -5)$$, 'negative payment');
insert into t.ids select 'pay1', public.record_client_payment(t.id('c1'), 1000, '2027-01-02', 'bank_transfer', 'First half');
select t.check(t.bal(t.id('c1')) = 1500, 'payment lowers the balance');
select t.check((select state from public.money_charge_status where client_package_id = t.id('p1')) = 'partly_paid', 'membership partly paid');
select t.check((select paid_amount from public.money_charge_status where client_package_id = t.id('p1')) = 1000, 'paid amount');
select public.record_client_payment(t.id('c1'), 1500.00, '2027-01-03');
select t.check((select state from public.money_charge_status where client_package_id = t.id('p1')) = 'paid', 'membership paid');
select t.check((select method from public.money_transactions where kind = 'payment' and occurred_on = '2027-01-03') = 'cash', 'cash by default');

-- ---- Uncovered sessions: no price set -> no automatic charge
insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at)
select private.current_trainer_id(), t.id('c1'), (d::date + time '10:00') at time zone 'Europe/Prague', (d::date + time '11:00') at time zone 'Europe/Prague'
  from generate_series(date '2027-01-10', date '2027-01-16', interval '1 day') d;
insert into t.ids select 's' || extract(day from starts_at at time zone 'Europe/Prague')::int, id from public.training_sessions where client_id = t.id('c1');
update public.training_sessions set status = 'completed' where id in (t.id('s10'), t.id('s11'));
select t.check(t.bal(t.id('c1')) = 0, 'covered sessions add no charge');
update public.training_sessions set status = 'completed' where id = t.id('s12');
select t.check(t.charges_of(t.id('s12')) = 0, 'not covered, but no session price: no charge');

-- ---- With a session price, uncovered sessions are charged
update public.trainers set session_price = 600 where id = private.current_trainer_id();
update public.training_sessions set status = 'completed' where id = t.id('s13');
select t.check(t.charges_of(t.id('s13')) = 1, 'uncovered completed session charged');
select t.check(t.bal(t.id('c1')) = 600, 'client owes the session price');
select t.check((select occurred_on from public.money_transactions where session_id = t.id('s13')) = '2027-01-13', 'charged on the session day');
update public.training_sessions set status = 'completed' where id = t.id('s13');
select t.check(t.charges_of(t.id('s13')) = 1, 'same status again: still one charge');
update public.training_sessions set status = 'no_show' where id = t.id('s14');
select t.check(t.charges_of(t.id('s14')) = 1, 'uncovered no-show charged');
update public.training_sessions set status = 'cancelled', cancelled_by = 'client', late_cancellation = false where id = t.id('s15');
select t.check(t.charges_of(t.id('s15')) = 0, 'in-time client cancellation not charged');
update public.training_sessions set status = 'cancelled', cancelled_by = 'client', late_cancellation = true where id = t.id('s15');
select t.check(t.charges_of(t.id('s15')) = 1, 'late client cancellation charged');
update public.training_sessions set status = 'cancelled', cancelled_by = 'trainer' where id = t.id('s15');
select t.check(t.charges_of(t.id('s15')) = 0, 'trainer cancellation: charge voided');
select t.check((select auto_voided from public.money_transactions where session_id = t.id('s15')), 'voided automatically');
select t.check(t.bal(t.id('c1')) = 1200, 'balance = two uncovered sessions');

-- Reopen undoes the charge
update public.training_sessions set status = 'confirmed' where id = t.id('s14');
select t.check(t.charges_of(t.id('s14')) = 0, 'reopened session: charge voided');

-- Covering the session with a membership voids the charge
insert into t.ids select 'p2', public.assign_client_package(t.id('c1'), t.id('starter'), '2027-01-01', null, null, 1000);
select t.check(t.bal(t.id('c1')) = 1600, 'second membership charged at the given price');
select public.set_session_package(t.id('s13'), t.id('p2'));
select t.check(t.charges_of(t.id('s13')) = 0, 'session covered by a membership: charge voided');
select t.check(t.bal(t.id('c1')) = 1000, 'balance follows');
-- Moving a covered session between memberships creates no charge noise
select public.set_session_package(t.id('s10'), t.id('p2'));
select t.check((select count(*) from public.money_transactions where session_id = t.id('s10')) = 0, 'moving between memberships: no charge rows');
select public.set_session_package(t.id('s13'), null);
select t.check(t.charges_of(t.id('s13')) = 1, 'trainer sets no membership: charged again');

-- ---- Waiving: a charge voided by the trainer is not re-created
select public.void_money_transaction((select id from public.money_transactions where session_id = t.id('s13') and voided_at is null), 'Free trial');
select t.check(t.charges_of(t.id('s13')) = 0, 'trainer waived the charge');
update public.training_sessions set status = 'confirmed' where id = t.id('s13');
update public.training_sessions set status = 'completed' where id = t.id('s13');
select t.check(t.charges_of(t.id('s13')) = 0, 'waived charge stays waived');
select public.add_client_charge(t.id('c1'), 300, null, null, t.id('s13'));
select t.check((select amount from public.money_transactions where session_id = t.id('s13') and voided_at is null) = 300, 'manual session charge with another amount');
select t.expect_error($$select public.add_client_charge(t.id('c1'), 300, null, null, t.id('s13'))$$, 'second charge for the same session');
select t.expect_error($$select public.add_client_charge(t.id('c1'), 300, '  ')$$, 'manual charge without description');
select public.add_client_charge(t.id('c1'), 150, 'Protein shake', '2027-01-20');
select t.check(t.bal(t.id('c1')) = 2500 + 1000 + 300 + 150 - 2500, 'balance after manual charges');

-- ---- Session moves to another client: charge follows
insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at, status)
  values (private.current_trainer_id(), t.id('c1'), '2027-05-10 10:00 Europe/Prague', '2027-05-10 11:00 Europe/Prague', 'completed');
insert into t.ids select 's_may', id from public.training_sessions where starts_at = '2027-05-10 10:00 Europe/Prague';
select t.check((select client_id from public.money_transactions where session_id = t.id('s_may') and voided_at is null) = t.id('c1'), 'session outside memberships charged to client 1');
update public.training_sessions set client_id = t.id('c2') where id = t.id('s_may');
select t.check((select client_id from public.money_transactions where session_id = t.id('s_may') and voided_at is null) = t.id('c2'), 'charge moved to client 2');
select t.check((select count(*) from public.money_transactions where session_id = t.id('s_may') and client_id = t.id('c1') and auto_voided) = 1, 'client 1 charge voided');

-- ---- Voiding a payment, immutability
select public.void_money_transaction(t.id('pay1'), 'Entered twice');
select t.check((select state from public.money_charge_status where client_package_id = t.id('p1')) = 'partly_paid', 'voided payment no longer counts');
select t.expect_error($$update public.money_transactions set amount = 1 where id = t.id('pay1')$$, 'trainer edits ledger directly');
select t.expect_error($$insert into public.money_transactions (trainer_id, client_id, kind, amount, currency, occurred_on, method) values (private.current_trainer_id(), t.id('c1'), 'payment', 9, 'CZK', current_date, 'cash')$$, 'trainer inserts directly');
select t.expect_error($$delete from public.money_transactions$$, 'trainer deletes ledger rows');
reset role;
select t.expect_error($$update public.money_transactions set amount = 1 where id = t.id('pay1')$$, 'even the owner cannot edit amounts');
select t.expect_error($$update public.money_transactions set voided_at = null where id = t.id('pay1')$$, 'cannot un-void');
set role authenticated;

-- ---- Credit: paying in advance
select public.record_client_payment(t.id('c2'), 5000);
select t.check(t.bal(t.id('c2')) < 0, 'payment in advance shows as credit');

-- ---- Trainer B is isolated
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000002',false);
select t.check((select count(*) from public.money_transactions) = 0, 'B sees no A entries');
select t.check((select count(*) from public.client_money_balances) = 0, 'B sees no A balances');
select t.expect_error($$select public.record_client_payment(t.id('c1'), 100)$$, 'B records payment for A''s client');
select t.expect_error($$select public.void_money_transaction(t.id('pay1'))$$, 'B voids A''s entry');
select t.expect_error($$select public.add_client_charge(t.id('cb'), 100, 'x', null, t.id('s12'))$$, 'B charges for A''s session');

-- ---- Client 1 reads own entries only, cannot write
reset role;
update public.clients set user_id = 'cccccccc-0000-0000-0000-000000000001', joined_at = now() where id = t.id('c1');
set role authenticated;
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000001',false);
select t.check((select count(*) from public.money_transactions where client_id <> t.id('c1')) = 0, 'client sees only own entries');
select t.check((select count(*) from public.money_transactions) > 0, 'client sees own entries');
select t.check((select balance from public.client_money_balances) = (select sum(open_amount) from public.money_charge_status), 'client balance = open charges');
select t.expect_error($$select public.record_client_payment(t.id('c1'), 100)$$, 'client records own payment');
select t.expect_error($$select public.void_money_transaction((select id from public.money_transactions limit 1))$$, 'client voids a charge');

reset role;
select 'PAYMENT TESTS PASSED';
