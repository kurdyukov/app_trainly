-- =============================================================================
-- Trainly: one-time and membership sessions
--
-- The trainer's "New session" flow books a session as one of two kinds:
--
--   One-time session    has its own price (training_sessions.price). It never
--                       uses a membership. It is charged when it is booked (so
--                       it can be marked paid right away), and the charge is
--                       voided automatically if the session is cancelled in a
--                       way that does not count (by the trainer, or by the
--                       client in time).
--   Membership session  is booked on a chosen membership
--                       (training_sessions.client_package_id). When it counts
--                       (completed, no-show...), that membership is used first,
--                       if it is still valid with sessions left; otherwise the
--                       usual choice applies (the one that expires first).
--
-- A session with neither (older sessions, client bookings, permanent sessions)
-- works exactly as before.
--
-- Also adds create_client_membership(): sell a membership without a template,
-- typed in place (sessions, dates, price).
-- =============================================================================

alter table public.training_sessions
  add column price numeric(10,2) check (price >= 0 and price <= 1000000),
  add column client_package_id uuid,
  add foreign key (trainer_id, client_id, client_package_id)
      references public.client_packages (trainer_id, client_id, id),
  add check (price is null or client_package_id is null);

comment on column public.training_sessions.price is
  'One-time session: its own price, charged when booked. Such a session never uses a membership.';
comment on column public.training_sessions.client_package_id is
  'Membership session: the membership chosen when booking. Used first when the session counts.';

create index training_sessions_package_idx on public.training_sessions (client_package_id)
  where client_package_id is not null;

grant insert (price, client_package_id), update (price, client_package_id)
  on public.training_sessions to authenticated;

-- Moving a session to another client drops the membership chosen for the old one.
create function private.session_clear_package_on_client_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.client_id <> old.client_id and new.client_package_id is not distinct from old.client_package_id then
    new.client_package_id := null;
  end if;
  return new;
end $$;

create trigger training_sessions_clear_package
  before update of client_id on public.training_sessions
  for each row execute function private.session_clear_package_on_client_change();

-- -----------------------------------------------------------------------------
-- Which membership a counting session uses
-- -----------------------------------------------------------------------------
-- One-time sessions: none. Membership sessions: the chosen one while it is
-- valid on the day with sessions left. Otherwise: valid on the session's day,
-- sessions left, expires first (as before).
create or replace function private.pick_package(s public.training_sessions) returns uuid
language sql stable set search_path = '' as $$
  select p.id
    from public.client_packages p
    join public.trainers tr on tr.id = p.trainer_id
   where s.price is null
     and p.trainer_id = s.trainer_id
     and p.client_id = s.client_id
     and p.cancelled_at is null
     and p.purchased_on <= (s.starts_at at time zone tr.timezone)::date
     and (p.expires_on is null or p.expires_on >= (s.starts_at at time zone tr.timezone)::date)
     and private.package_balance(p.id) > 0
   order by (p.id = s.client_package_id) desc nulls last, p.expires_on nulls last, p.purchased_on, p.created_at
   limit 1;
$$;

-- -----------------------------------------------------------------------------
-- Automatic charge of a session
-- -----------------------------------------------------------------------------
-- As before, plus one-time sessions: charged at their own price from booking
-- on (confirmed or completed), and while they count after a cancellation or
-- no-show. A changed price replaces the automatic charge.
create or replace function private.sync_session_charge(p_session_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s        public.training_sessions;
  tr       public.trainers;
  v_should boolean;
  v_price  numeric;
  v_live   public.money_transactions;
begin
  select * into s from public.training_sessions where id = p_session_id;
  if not found then
    return;
  end if;
  select * into tr from public.trainers where id = s.trainer_id;

  if s.price is not null then
    v_should := (s.status in ('confirmed', 'completed') or coalesce(private.session_deducts(s), false))
                and private.session_package(s.id) is null;
    v_price  := s.price;
  else
    -- Counts as a used session, and no membership covers it.
    v_should := coalesce(private.session_deducts(s), false)
                and private.session_package(s.id) is null;
    v_price  := tr.session_price;
  end if;

  select * into v_live from public.money_transactions
   where session_id = s.id and kind = 'charge' and voided_at is null;

  -- Void our own charge once its reason is gone (or the session changed client,
  -- or its own price changed).
  if v_live.id is not null and v_live.is_auto
     and (not v_should or v_live.client_id <> s.client_id
          or (s.price is not null and v_live.amount <> s.price)) then
    update public.money_transactions
       set voided_at = now(), voided_by = auth.uid(), auto_voided = true,
           void_reason = case when v_live.client_id <> s.client_id then 'Session moved to another client'
                              when v_should then 'Session price changed'
                              when s.price is not null and s.status = 'cancelled' then 'Session cancelled'
                              when not coalesce(private.session_deducts(s), false) and s.price is null then 'Session no longer counts'
                              else 'Session covered by a membership' end
     where id = v_live.id;
    v_live := null;
  end if;

  if v_should and v_live.id is null and coalesce(v_price, 0) > 0
     -- The trainer waived a charge for this session: leave it waived.
     and not exists (select 1 from public.money_transactions
                      where session_id = s.id and kind = 'charge' and client_id = s.client_id
                        and voided_at is not null and not auto_voided) then
    insert into public.money_transactions
      (trainer_id, client_id, kind, amount, currency, occurred_on, source, session_id, is_auto, created_by)
    values
      (s.trainer_id, s.client_id, 'charge', v_price, tr.currency,
       (s.starts_at at time zone tr.timezone)::date, 'session', s.id, true, auth.uid());
  end if;
end $$;

-- Also re-check the charge when the price changes.
drop trigger training_sessions_sync_charge on public.training_sessions;
create constraint trigger training_sessions_sync_charge
  after insert or update of status, cancelled_by, late_cancellation, client_id, price on public.training_sessions
  deferrable initially deferred
  for each row execute function private.sync_session_charge_from_session();

-- -----------------------------------------------------------------------------
-- Sell a membership typed in place (no template). Returns the new membership id.
-- The price, if above zero, is charged automatically (client_packages_charge).
-- -----------------------------------------------------------------------------
create function public.create_client_membership(
  p_client_id      uuid,
  p_name           text,
  p_session_count  int,
  p_purchased_on   date    default null,
  p_expires_on     date    default null,
  p_price          numeric default null,
  p_note           text    default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_client  public.clients := private.my_client(p_client_id);
  v_tr      public.trainers;
  v_day     date;
  v_id      uuid;
begin
  select * into v_tr from public.trainers where id = v_client.trainer_id;
  v_day := coalesce(p_purchased_on, (now() at time zone v_tr.timezone)::date);
  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Give the membership a name' using errcode = '22023';
  end if;
  if p_session_count is null or p_session_count < 1 or p_session_count > 1000 then
    raise exception 'Number of sessions must be 1 to 1000' using errcode = '22023';
  end if;
  if p_expires_on < v_day then
    raise exception 'Expiry date must not be before the start date' using errcode = '22023';
  end if;
  if p_price < 0 or p_price > 1000000 then
    raise exception 'Enter an amount above zero' using errcode = '22023';
  end if;

  perform private.lock_client_packages(v_client.id);
  insert into public.client_packages
    (trainer_id, client_id, template_id, name, session_count, price, currency, purchased_on, expires_on, note, created_by)
  values
    (v_tr.id, v_client.id, null, trim(p_name), p_session_count, round(p_price, 2), v_tr.currency,
     v_day, p_expires_on, nullif(trim(p_note), ''), auth.uid())
  returning id into v_id;

  insert into public.package_transactions
    (trainer_id, client_id, client_package_id, kind, sessions_delta, new_expires_on, created_by)
  values
    (v_tr.id, v_client.id, v_id, 'purchase', p_session_count, p_expires_on, auth.uid());
  return v_id;
end $$;

revoke execute on function public.create_client_membership(uuid, text, int, date, date, numeric, text) from public, anon;
grant execute on function public.create_client_membership(uuid, text, int, date, date, numeric, text) to authenticated;
revoke execute on function private.session_clear_package_on_client_change() from public, anon;

-- -----------------------------------------------------------------------------
-- Book a session from the trainer's "New session" flow, all or nothing:
--   one-time    p_price set
--   membership  p_package_id (an existing membership of the client), or
--               p_membership: a new one typed in place
--               {"name", "session_count", "purchased_on", "expires_on", "price", "note"}
-- p_paid_method set: the client paid now (the session price, or the new
-- membership's price); recorded as a payment. Returns the new session id.
-- The overlap, working-hours and time-off rules of sessions apply as usual.
-- -----------------------------------------------------------------------------
create function public.book_session(
  p_client_id     uuid,
  p_starts_at     timestamptz,
  p_ends_at       timestamptz,
  p_location      text    default null,
  p_notes         text    default null,
  p_price         numeric default null,
  p_package_id    uuid    default null,
  p_membership    jsonb   default null,
  p_paid_method   public.payment_method default null,
  p_payment_note  text    default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_client  public.clients := private.my_client(p_client_id);
  v_tr      public.trainers;
  v_pkg     public.client_packages;
  v_amount  numeric;
  v_id      uuid;
begin
  select * into v_tr from public.trainers where id = v_client.trainer_id;
  if v_client.status <> 'active' then
    raise exception 'This client is inactive' using errcode = '22023';
  end if;
  if p_price is not null and (p_package_id is not null or p_membership is not null) then
    raise exception 'Not allowed' using errcode = '22023';
  end if;
  if p_price < 0 or p_price > 1000000 then
    raise exception 'Enter an amount above zero' using errcode = '22023';
  end if;

  if p_membership is not null then
    p_package_id := public.create_client_membership(
      v_client.id,
      p_membership ->> 'name',
      (p_membership ->> 'session_count')::int,
      (p_membership ->> 'purchased_on')::date,
      (p_membership ->> 'expires_on')::date,
      (p_membership ->> 'price')::numeric,
      p_membership ->> 'note');
  end if;
  if p_package_id is not null then
    select * into v_pkg from public.client_packages
     where id = p_package_id and client_id = v_client.id;
    if not found then
      raise exception 'Membership not found' using errcode = '42501';
    end if;
    if v_pkg.cancelled_at is not null then
      raise exception 'This membership is cancelled' using errcode = '22023';
    end if;
  end if;

  insert into public.training_sessions
    (trainer_id, client_id, starts_at, ends_at, location, notes, price, client_package_id)
  values
    (v_tr.id, v_client.id, p_starts_at, p_ends_at, nullif(trim(p_location), ''), nullif(trim(p_notes), ''),
     round(p_price, 2), p_package_id)
  returning id into v_id;

  if p_paid_method is not null then
    v_amount := case when p_price is not null then p_price
                     when p_membership is not null then v_pkg.price end;
    if coalesce(v_amount, 0) > 0 then
      perform public.record_client_payment(v_client.id, v_amount, null, p_paid_method, p_payment_note);
    end if;
  end if;
  return v_id;
end $$;

revoke execute on function public.book_session(uuid, timestamptz, timestamptz, text, text, numeric, uuid, jsonb, public.payment_method, text) from public, anon;
grant execute on function public.book_session(uuid, timestamptz, timestamptz, text, text, numeric, uuid, jsonb, public.payment_method, text) to authenticated;
