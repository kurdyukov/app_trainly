-- =============================================================================
-- Trainly: payments and debts
--
-- A money ledger per client, kept apart from the session-balance ledger
-- (package_transactions). Nothing is processed online: the trainer records
-- what the client owes (charges) and what the client paid (cash, transfer...).
--
-- Adds
--   trainers.session_price    price of one session that no membership covers
--   money_transactions        the money ledger: charges and payments.
--                             Append-only: a mistake is voided (with a reason),
--                             never edited or deleted.
--   client_money_balances     (view) charged, paid and balance per client
--   money_charge_status       (view) each charge with how much of it is paid
--
-- Charges made automatically
--   * Membership sold with a price above zero: one charge for the price.
--   * Session that uses a session (done, no-show, late cancellation, by the
--     trainer's rules) but no membership covers it: one charge at
--     trainers.session_price, if that price is set. When the session stops
--     counting, gets covered by a membership, or moves to another client, the
--     charge is voided automatically. A charge the trainer voids by hand
--     ("waived") is not created again for that session.
--
-- Balance = live charges - live payments, per client and currency.
-- Positive: the client owes. Negative: the client has paid in advance (credit).
-- Payments pay off charges oldest first, which gives each charge (and so each
-- membership) a paid / partly paid / unpaid state without linking them by hand.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Price of a session that no membership covers
-- -----------------------------------------------------------------------------
alter table public.trainers
  add column session_price numeric(10,2) check (session_price >= 0 and session_price <= 1000000);
comment on column public.trainers.session_price is
  'Charged for a session that uses a session but no membership covers it. Empty = no automatic charge.';

grant update (session_price) on public.trainers to authenticated;

-- -----------------------------------------------------------------------------
-- Code lists
-- -----------------------------------------------------------------------------
create type public.money_transaction_kind as enum ('charge', 'payment');
create type public.charge_source as enum (
  'membership',   -- a membership sold
  'session',      -- a session not covered by a membership
  'manual'        -- anything else the trainer charges
);
create type public.payment_method as enum ('cash', 'bank_transfer', 'card', 'other');

-- -----------------------------------------------------------------------------
-- money_transactions: the money ledger (append-only, void instead of delete)
-- -----------------------------------------------------------------------------
create table public.money_transactions (
  id                 uuid primary key default gen_random_uuid(),
  trainer_id         uuid not null references public.trainers (id) on delete cascade,
  client_id          uuid not null,
  kind               public.money_transaction_kind not null,
  amount             numeric(10,2) not null check (amount > 0 and amount <= 1000000),
  currency           char(3) not null,
  occurred_on        date not null,                    -- day charged / day paid
  source             public.charge_source,             -- charges only
  method             public.payment_method,            -- payments only
  client_package_id  uuid,                             -- membership charge
  session_id         uuid,                             -- session charge
  description        text check (length(description) <= 200),
  note               text check (length(note) <= 1000),
  is_auto            boolean not null default false,   -- made by the app, not typed by the trainer
  created_by         uuid references auth.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  voided_at          timestamptz,
  voided_by          uuid references auth.users (id) on delete set null,
  void_reason        text check (length(void_reason) <= 500),
  auto_voided        boolean not null default false,   -- voided by the app (e.g. session became covered)
  foreign key (trainer_id, client_id)         references public.clients (trainer_id, id),
  foreign key (trainer_id, client_id, client_package_id) references public.client_packages (trainer_id, client_id, id),
  foreign key (trainer_id, session_id)        references public.training_sessions (trainer_id, id),
  check (case kind
    when 'charge'  then source is not null and method is null
                        and (source <> 'membership' or client_package_id is not null)
                        and (source <> 'session'    or session_id is not null)
                        and (source <> 'manual'     or (client_package_id is null and session_id is null
                                                        and length(trim(description)) > 0))
    when 'payment' then method is not null and source is null and client_package_id is null and session_id is null
  end),
  check (voided_at is not null or (voided_by is null and void_reason is null and not auto_voided))
);
create index money_transactions_client_idx  on public.money_transactions (client_id, occurred_on desc, created_at desc);
create index money_transactions_trainer_idx on public.money_transactions (trainer_id, occurred_on desc);
-- At most one live charge per session and per membership.
create unique index money_transactions_one_session_charge on public.money_transactions (session_id)
  where kind = 'charge' and session_id is not null and voided_at is null;
create unique index money_transactions_one_membership_charge on public.money_transactions (client_package_id)
  where kind = 'charge' and client_package_id is not null and voided_at is null;

comment on table public.money_transactions is
  'Money ledger: what a client was charged and what they paid. Append-only; mistakes are voided with a reason. Changed only through functions.';
comment on column public.money_transactions.amount is 'Always positive; kind says which way it goes.';
comment on column public.money_transactions.is_auto is 'Made by the app (membership sold, session not covered).';
comment on column public.money_transactions.auto_voided is 'Voided by the app because the reason for the charge went away. A charge voided by the trainer is not re-created.';

-- Only one change is allowed: voiding a live row. Everything else stays as written.
create function private.money_transactions_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.voided_at is not null
     or new.voided_at is null
     or (to_jsonb(new) - array['voided_at', 'voided_by', 'void_reason', 'auto_voided'])
        is distinct from (to_jsonb(old) - array['voided_at', 'voided_by', 'void_reason', 'auto_voided']) then
    raise exception 'Ledger rows cannot be changed; void it and add a new one instead'
      using errcode = '42501';
  end if;
  return new;
end $$;

create trigger money_transactions_append_only
  before update on public.money_transactions
  for each row execute function private.money_transactions_guard();

-- -----------------------------------------------------------------------------
-- Balance per client (computed, never stored)
-- -----------------------------------------------------------------------------
create view public.client_money_balances with (security_invoker = true) as
select
  m.trainer_id,
  m.client_id,
  m.currency,
  coalesce(sum(m.amount) filter (where m.kind = 'charge'), 0)                       as charged,
  coalesce(sum(m.amount) filter (where m.kind = 'payment'), 0)                      as paid,
  coalesce(sum(case m.kind when 'charge' then m.amount else -m.amount end), 0)      as balance,
  max(m.occurred_on) filter (where m.kind = 'payment')                              as last_payment_on
from public.money_transactions m
where m.voided_at is null
group by m.trainer_id, m.client_id, m.currency;
comment on view public.client_money_balances is
  'Per client and currency: charged, paid and balance (positive = owes, negative = paid in advance). Voided rows do not count.';

-- -----------------------------------------------------------------------------
-- Each charge with how much of it is paid (payments pay oldest charges first)
-- -----------------------------------------------------------------------------
create view public.money_charge_status with (security_invoker = true) as
with live as (
  select * from public.money_transactions where voided_at is null
),
paid as (
  select client_id, currency, sum(amount) as total
    from live where kind = 'payment'
   group by client_id, currency
),
charges as (
  select c.*,
         sum(c.amount) over (partition by c.client_id, c.currency
                             order by c.occurred_on, c.created_at, c.id
                             rows between unbounded preceding and current row) - c.amount as before
    from live c
   where c.kind = 'charge'
)
select
  c.id, c.trainer_id, c.client_id, c.amount, c.currency, c.occurred_on, c.source,
  c.client_package_id, c.session_id, c.description, c.is_auto, c.created_at,
  least(c.amount, greatest(0, coalesce(p.total, 0) - c.before))      as paid_amount,
  c.amount - least(c.amount, greatest(0, coalesce(p.total, 0) - c.before)) as open_amount,
  case
    when coalesce(p.total, 0) - c.before >= c.amount then 'paid'
    when coalesce(p.total, 0) - c.before > 0          then 'partly_paid'
    else 'unpaid'
  end as state
from charges c
left join paid p on p.client_id = c.client_id and p.currency = c.currency;
comment on view public.money_charge_status is
  'Live charges with paid_amount, open_amount and state (paid, partly_paid, unpaid). Payments are applied to the oldest charges first.';

-- -----------------------------------------------------------------------------
-- Security: both sides read; changes only through the functions below
-- -----------------------------------------------------------------------------
alter table public.money_transactions enable row level security;

create policy money_transactions_trainer_select on public.money_transactions for select to authenticated
  using (trainer_id = (select private.current_trainer_id()));
create policy money_transactions_client_select on public.money_transactions for select to authenticated
  using (client_id in (select private.current_client_ids()));

grant select on public.money_transactions    to authenticated;
grant select on public.client_money_balances to authenticated;
grant select on public.money_charge_status   to authenticated;

-- =============================================================================
-- Automatic charges
-- =============================================================================

-- A membership sold with a price: charge it on the day of the sale.
create function private.charge_new_membership() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.price, 0) > 0 then
    insert into public.money_transactions
      (trainer_id, client_id, kind, amount, currency, occurred_on, source, client_package_id, is_auto, created_by)
    values
      (new.trainer_id, new.client_id, 'charge', new.price, new.currency,
       (now() at time zone (select timezone from public.trainers where id = new.trainer_id))::date,
       'membership', new.id, true, auth.uid());
  end if;
  return null;
end $$;

create trigger client_packages_charge
  after insert on public.client_packages
  for each row execute function private.charge_new_membership();

-- Bring a session's automatic charge in line with the session as it is now.
-- Idempotent: safe to call any number of times.
create function private.sync_session_charge(p_session_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s        public.training_sessions;
  tr       public.trainers;
  v_should boolean;
  v_live   public.money_transactions;
begin
  select * into s from public.training_sessions where id = p_session_id;
  if not found then
    return;
  end if;
  select * into tr from public.trainers where id = s.trainer_id;

  -- Counts as a used session, and no membership covers it.
  v_should := coalesce(private.session_deducts(s), false)
              and private.session_package(s.id) is null;

  select * into v_live from public.money_transactions
   where session_id = s.id and kind = 'charge' and voided_at is null;

  -- Void our own charge once its reason is gone (or the session changed client).
  if v_live.id is not null and v_live.is_auto and (not v_should or v_live.client_id <> s.client_id) then
    update public.money_transactions
       set voided_at = now(), voided_by = auth.uid(), auto_voided = true,
           void_reason = case when v_live.client_id <> s.client_id then 'Session moved to another client'
                              when not coalesce(private.session_deducts(s), false) then 'Session no longer counts'
                              else 'Session covered by a membership' end
     where id = v_live.id;
    v_live := null;
  end if;

  if v_should and v_live.id is null and coalesce(tr.session_price, 0) > 0
     -- The trainer waived a charge for this session: leave it waived.
     and not exists (select 1 from public.money_transactions
                      where session_id = s.id and kind = 'charge' and client_id = s.client_id
                        and voided_at is not null and not auto_voided) then
    insert into public.money_transactions
      (trainer_id, client_id, kind, amount, currency, occurred_on, source, session_id, is_auto, created_by)
    values
      (s.trainer_id, s.client_id, 'charge', tr.session_price, tr.currency,
       (s.starts_at at time zone tr.timezone)::date, 'session', s.id, true, auth.uid());
  end if;
end $$;

-- Run at the end of the transaction, when the session and its membership
-- ledger have both settled (a session moving between memberships writes a
-- return and a use; checking in between would charge and void for nothing).
create function private.sync_session_charge_from_session() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.sync_session_charge(new.id);
  return null;
end $$;

create function private.sync_session_charge_from_ledger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.sync_session_charge(new.session_id);
  return null;
end $$;

create constraint trigger training_sessions_sync_charge
  after insert or update of status, cancelled_by, late_cancellation, client_id on public.training_sessions
  deferrable initially deferred
  for each row execute function private.sync_session_charge_from_session();

create constraint trigger package_transactions_sync_charge
  after insert on public.package_transactions
  deferrable initially deferred
  for each row when (new.session_id is not null)
  execute function private.sync_session_charge_from_ledger();

-- =============================================================================
-- Trainer functions
-- =============================================================================

create function private.my_client(p_client_id uuid) returns public.clients
language plpgsql security definer set search_path = '' as $$
declare v_client public.clients;
begin
  select * into v_client from public.clients
   where id = p_client_id and trainer_id = private.current_trainer_id();
  if not found then
    raise exception 'Client not found' using errcode = '42501';
  end if;
  return v_client;
end $$;

create function private.check_amount(p_amount numeric) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then
    raise exception 'Enter an amount above zero' using errcode = '22023';
  end if;
end $$;

-- Record money received from a client. Returns the new row id.
create function public.record_client_payment(
  p_client_id uuid,
  p_amount    numeric,
  p_paid_on   date default null,
  p_method    public.payment_method default 'cash',
  p_note      text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_client public.clients := private.my_client(p_client_id);
  v_tr     public.trainers;
  v_id     uuid;
begin
  perform private.check_amount(p_amount);
  select * into v_tr from public.trainers where id = v_client.trainer_id;
  insert into public.money_transactions
    (trainer_id, client_id, kind, amount, currency, occurred_on, method, note, created_by)
  values
    (v_tr.id, v_client.id, 'payment', round(p_amount, 2), v_tr.currency,
     coalesce(p_paid_on, (now() at time zone v_tr.timezone)::date),
     coalesce(p_method, 'cash'), nullif(trim(p_note), ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- Charge a client by hand: anything else, or a session (e.g. after a waived
-- automatic charge, or when no session price is set). Returns the new row id.
create function public.add_client_charge(
  p_client_id   uuid,
  p_amount      numeric,
  p_description text,
  p_charged_on  date default null,
  p_session_id  uuid default null,
  p_note        text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_client  public.clients := private.my_client(p_client_id);
  v_tr      public.trainers;
  v_session public.training_sessions;
  v_id      uuid;
begin
  perform private.check_amount(p_amount);
  select * into v_tr from public.trainers where id = v_client.trainer_id;
  if p_session_id is not null then
    select * into v_session from public.training_sessions
     where id = p_session_id and trainer_id = v_tr.id and client_id = v_client.id;
    if not found then
      raise exception 'Session not found' using errcode = '42501';
    end if;
    if exists (select 1 from public.money_transactions
                where session_id = p_session_id and kind = 'charge' and voided_at is null) then
      raise exception 'This session already has a charge' using errcode = '22023';
    end if;
  elsif length(trim(coalesce(p_description, ''))) = 0 then
    raise exception 'Write what the charge is for' using errcode = '22023';
  end if;

  insert into public.money_transactions
    (trainer_id, client_id, kind, amount, currency, occurred_on, source, session_id, description, note, created_by)
  values
    (v_tr.id, v_client.id, 'charge', round(p_amount, 2), v_tr.currency,
     coalesce(p_charged_on,
              (v_session.starts_at at time zone v_tr.timezone)::date,
              (now() at time zone v_tr.timezone)::date),
     case when p_session_id is null then 'manual' else 'session' end::public.charge_source,
     p_session_id, nullif(trim(p_description), ''), nullif(trim(p_note), ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- Void a charge (e.g. waive it) or a payment entered by mistake. The row stays
-- in the history, struck through.
create function public.void_money_transaction(p_id uuid, p_reason text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_row public.money_transactions;
begin
  select * into v_row from public.money_transactions
   where id = p_id and trainer_id = private.current_trainer_id()
   for update;
  if not found then
    raise exception 'Entry not found' using errcode = '42501';
  end if;
  if v_row.voided_at is not null then
    return;
  end if;
  update public.money_transactions
     set voided_at = now(), voided_by = auth.uid(), void_reason = nullif(trim(p_reason), '')
   where id = p_id;
end $$;

-- =============================================================================
-- Function privileges
-- =============================================================================
revoke execute on all functions in schema public  from public, anon;
revoke execute on all functions in schema private from public, anon;

grant execute on function public.record_client_payment(uuid, numeric, date, public.payment_method, text) to authenticated;
grant execute on function public.add_client_charge(uuid, numeric, text, date, uuid, text)              to authenticated;
grant execute on function public.void_money_transaction(uuid, text)                                     to authenticated;
