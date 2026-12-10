\set ON_ERROR_STOP 1
\set QUIET 1
-- Runs on a fresh database after both migrations (see run.sh).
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
-- left sessions of a membership
create function t.left_of(p uuid) returns int language sql stable as
  $$ select sessions_left::int from public.client_package_balances where id = p $$;
grant execute on function t.left_of(uuid) to authenticated;

insert into auth.users (id, email) values
 ('aaaaaaaa-0000-0000-0000-000000000001','trainerA@x'),
 ('aaaaaaaa-0000-0000-0000-000000000002','trainerB@x'),
 ('cccccccc-0000-0000-0000-000000000001','client1@x'),
 ('cccccccc-0000-0000-0000-000000000002','client2@x');

set role authenticated;
-- ===== Trainer B (to check isolation later)
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000002',false);
insert into public.trainers (user_id, display_name) values (auth.uid(), 'Trainer B');

-- ===== Trainer A
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000001',false);
insert into public.trainers (user_id, display_name) values (auth.uid(), 'Trainer A');
insert into public.clients (trainer_id, full_name) values (private.current_trainer_id(), 'Client One');
insert into public.clients (trainer_id, full_name) values (private.current_trainer_id(), 'Client Two');
insert into t.ids select 'c1', id from public.clients where full_name = 'Client One';
insert into t.ids select 'c2', id from public.clients where full_name = 'Client Two';

insert into public.package_templates (trainer_id, name, session_count, validity_days, price)
  values (private.current_trainer_id(), 'Starter', 5, 60, 2500);
insert into public.package_templates (trainer_id, name, session_count, validity_days, price)
  values (private.current_trainer_id(), 'Single', 1, 30, 600);
insert into t.ids select 'starter', id from public.package_templates where name = 'Starter';
insert into t.ids select 'single',  id from public.package_templates where name = 'Single';
select t.expect_error($$delete from public.package_templates$$, 'trainer deletes a template (archive instead)');

-- Two memberships for client 1: Starter (expires 2027-03-01) and Single (expires 2027-01-30)
insert into t.ids select 'p_starter', public.assign_client_package(t.id('c1'), t.id('starter'), '2027-01-01');
insert into t.ids select 'p_single',  public.assign_client_package(t.id('c1'), t.id('single'),  '2027-01-01');
select t.check((select expires_on from public.client_packages where id = t.id('p_starter')) = '2027-03-01', 'expiry = start + 60 days - 1');
select t.check((select price from public.client_packages where id = t.id('p_starter')) = 2500, 'price copied from template');
select t.check(t.left_of(t.id('p_starter')) = 5, 'starter has 5 sessions');
select t.check((select state from public.client_package_balances where id = t.id('p_starter')) in ('active','upcoming'), 'state computed');

select t.expect_error($$insert into public.client_packages (trainer_id, client_id, name, session_count, purchased_on) values (private.current_trainer_id(), t.id('c1'), 'x', 99, '2027-01-01')$$, 'trainer inserts membership directly');
select t.expect_error($$insert into public.package_transactions (trainer_id, client_id, client_package_id, kind, sessions_delta) values (private.current_trainer_id(), t.id('c1'), t.id('p_starter'), 'purchase', 99)$$, 'trainer writes ledger directly');

-- Sessions on 2027-01-10, 01-11, 01-12 ...
insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at)
select private.current_trainer_id(), t.id('c1'), (d::date + time '10:00') at time zone 'Europe/Prague', (d::date + time '11:00') at time zone 'Europe/Prague'
  from generate_series(date '2027-01-10', date '2027-01-16', interval '1 day') d;
insert into t.ids select 's' || extract(day from starts_at at time zone 'Europe/Prague')::int, id from public.training_sessions;

select t.check((select count(*) from public.package_transactions where kind = 'session_used') = 0, 'booking does not deduct');

-- Completed: uses the earliest-expiring (Single)
update public.training_sessions set status = 'completed' where id = t.id('s10');
select t.check(t.left_of(t.id('p_single')) = 0 and t.left_of(t.id('p_starter')) = 5, 'completed session uses earliest-expiring membership');
-- Next one: Single used up, falls to Starter
update public.training_sessions set status = 'completed' where id = t.id('s11');
select t.check(t.left_of(t.id('p_starter')) = 4, 'then the next membership');
select t.check((select state from public.client_package_balances where id = t.id('p_single')) = 'used_up', 'single is used up');

-- Undo: back to confirmed returns the session
update public.training_sessions set status = 'confirmed' where id = t.id('s11');
select t.check(t.left_of(t.id('p_starter')) = 5, 'reopening returns the session');
select t.check((select count(*) from public.package_transactions where session_id = t.id('s11')) = 2, 'both rows kept in ledger');
update public.training_sessions set status = 'completed' where id = t.id('s11');
select t.check(t.left_of(t.id('p_starter')) = 4, 'completing again deducts once');
update public.training_sessions set status = 'completed' where id = t.id('s11');
select t.check(t.left_of(t.id('p_starter')) = 4, 'same status again: no double deduction');

-- Trainer cancellation never deducts
update public.training_sessions set status = 'cancelled', cancelled_by = 'trainer', late_cancellation = true where id = t.id('s12');
select t.check(t.left_of(t.id('p_starter')) = 4, 'trainer cancellation does not deduct');
select t.check((select late_cancellation from public.training_sessions where id = t.id('s12')) = false, 'late flag cleared for trainer cancellation');
-- Client in-time cancellation does not deduct
update public.training_sessions set status = 'cancelled', cancelled_by = 'client', late_cancellation = false where id = t.id('s13');
select t.check(t.left_of(t.id('p_starter')) = 4, 'client cancellation in time does not deduct');
-- Late client cancellation deducts
update public.training_sessions set status = 'cancelled', cancelled_by = 'client', late_cancellation = true where id = t.id('s14');
select t.check(t.left_of(t.id('p_starter')) = 3, 'late client cancellation deducts');
-- No-show deducts
update public.training_sessions set status = 'no_show' where id = t.id('s15');
select t.check(t.left_of(t.id('p_starter')) = 2, 'no-show deducts');
-- Policy off: late cancellation does not deduct
update public.trainers set late_cancel_deducts = false, no_show_deducts = false;
update public.training_sessions set status = 'cancelled', cancelled_by = 'client', late_cancellation = true where id = t.id('s16');
select t.check(t.left_of(t.id('p_starter')) = 2, 'late cancellation with policy off does not deduct');
update public.trainers set late_cancel_deducts = true, no_show_deducts = true;

-- Trainer moves session 11 from Starter to... Single has none left
select t.expect_error($$select public.set_session_package(t.id('s11'), t.id('p_single'))$$, 'move to a membership with none left');
select public.set_session_package(t.id('s11'), null);
select t.check(t.left_of(t.id('p_starter')) = 3, 'set to no membership returns the session');
select public.set_session_package(t.id('s11'), t.id('p_starter'));
select t.check(t.left_of(t.id('p_starter')) = 2, 'trainer picks a membership');
select t.expect_error($$select public.set_session_package(t.id('s13'), t.id('p_starter'))$$, 'in-time cancellation cannot use a membership');

-- Adjustments
select t.expect_error($$select public.adjust_client_package(t.id('p_starter'), 1, '  ')$$, 'adjustment without note');
select t.expect_error($$select public.adjust_client_package(t.id('p_starter'), -3, 'oops')$$, 'adjustment below zero');
select public.adjust_client_package(t.id('p_starter'), 1, 'Bonus session');
select t.check(t.left_of(t.id('p_starter')) = 3, 'adjustment adds a session');
select t.check((select sessions_adjusted from public.client_package_balances where id = t.id('p_starter')) = 1, 'adjustment shown separately');

-- Expiry: sessions after expiry are not covered; extension is logged
select public.change_client_package_expiry(t.id('p_starter'), '2027-01-20', 'Shortened');
insert into public.training_sessions (trainer_id, client_id, starts_at, ends_at, status)
  values (private.current_trainer_id(), t.id('c1'), '2027-01-25 10:00 Europe/Prague', '2027-01-25 11:00 Europe/Prague', 'completed');
select t.check(not exists (select 1 from public.package_transactions x join public.training_sessions s on s.id = x.session_id where s.starts_at = '2027-01-25 10:00 Europe/Prague'),
  'session after expiry is not covered');
select public.change_client_package_expiry(t.id('p_starter'), '2027-04-30', 'Holiday extension');
select t.check((select count(*) from public.package_transactions where client_package_id = t.id('p_starter') and kind = 'expiry_change') = 2, 'expiry changes logged');
select t.check((select previous_expires_on from public.package_transactions where note = 'Holiday extension') = '2027-01-20', 'old date kept');
select t.expect_error($$update public.package_transactions set sessions_delta = 100$$, 'ledger rows cannot be edited');

-- Session moved to another client: deduction follows
insert into t.ids select 'p_c2', public.assign_client_package(t.id('c2'), t.id('starter'), '2027-01-01');
update public.training_sessions set client_id = t.id('c2') where id = t.id('s10');
select t.check(t.left_of(t.id('p_single')) = 1 and t.left_of(t.id('p_c2')) = 4, 'changing the client moves the deduction');

-- Cancel a membership: no longer used
select public.cancel_client_package(t.id('p_c2'), 'Sold by mistake');
update public.training_sessions set status = 'confirmed' where id = t.id('s10');
update public.training_sessions set status = 'completed' where id = t.id('s10');
select t.check(t.left_of(t.id('p_c2')) = 5, 'cancelled membership is not used');
select t.check((select state from public.client_package_balances where id = t.id('p_c2')) = 'cancelled', 'cancelled state');

-- ===== Trainer B sees nothing and changes nothing
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-0000-0000-000000000002',false);
select t.check((select count(*) from public.client_package_balances) = 0, 'B sees no memberships of A');
select t.check((select count(*) from public.package_templates) = 0, 'B sees no templates of A');
select t.check((select count(*) from public.package_transactions) = 0, 'B sees no ledger of A');
select t.expect_error($$select public.adjust_client_package(t.id('p_starter'), 5, 'steal')$$, 'B adjusts A''s membership');
select t.expect_error($$select public.assign_client_package(t.id('c1'), t.id('starter'))$$, 'B assigns to A''s client');

-- ===== Client 1 sees own memberships only
reset role;
update public.clients set user_id = 'cccccccc-0000-0000-0000-000000000001', joined_at = now() where id = t.id('c1');
set role authenticated;
select set_config('request.jwt.claim.sub','cccccccc-0000-0000-0000-000000000001',false);
select t.check((select count(*) from public.client_package_balances) = 2, 'client sees own two memberships');
select t.check((select count(*) from public.package_templates) = 0, 'client does not see templates');
select t.check((select count(*) from public.package_transactions where client_id <> t.id('c1')) = 0, 'client sees only own ledger');
select t.expect_error($$select public.adjust_client_package(t.id('p_starter'), 5, 'free')$$, 'client adjusts own balance');
select t.expect_error($$select public.set_session_package(t.id('s11'), null)$$, 'client changes which membership is used');

reset role;
select 'MEMBERSHIP TESTS PASSED';
