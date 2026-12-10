-- =============================================================================
-- Trainly: memberships and session balances
--
-- Adds
--   package_templates     reusable membership definitions ("10 sessions, 90 days")
--   client_packages       a membership sold to one client (a snapshot of the
--                         template at the time of sale)
--   package_transactions  the session-balance ledger. Append-only: every change
--                         to a balance or an expiry date is a new row.
--   client_package_balances (view) balance and state per membership, always
--                         computed from the ledger, never stored.
--
-- Rules (agreed defaults, see docs/database-schema.md)
--   * Booking never deducts. A session deducts one when it becomes completed,
--     a no-show (if the trainer's policy says so) or a late cancellation by the
--     client (if the policy says so). Cancellation by the trainer never deducts.
--   * The membership used is the one that expires first among those valid on
--     the session's day with sessions left. The trainer can pick another.
--   * If nothing covers the session, nothing is deducted: the session is "not
--     covered". Balances never go below zero. (Payments will charge for these.)
--   * Unused sessions expire with the membership. The trainer can change the
--     expiry date; the old and new date are kept in the ledger.
--   * Undoing a deduction (e.g. "completed" set back to "confirmed") writes a
--     return row; nothing is ever updated or deleted in the ledger.
--
-- Price and currency are stored on the membership so the payments ledger
-- (next step) can charge for it. Payment status will be derived from that
-- ledger, so it is not a column here.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Cancellation policy, per trainer
-- -----------------------------------------------------------------------------
alter table public.trainers
  add column late_cancel_hours   int     not null default 24 check (late_cancel_hours between 0 and 168),
  add column late_cancel_deducts boolean not null default true,
  add column no_show_deducts     boolean not null default true;
comment on column public.trainers.late_cancel_hours   is 'A client cancellation less than this many hours before the start is late.';
comment on column public.trainers.late_cancel_deducts is 'Whether a late cancellation by the client uses a membership session.';
comment on column public.trainers.no_show_deducts     is 'Whether a no-show uses a membership session.';

grant update (late_cancel_hours, late_cancel_deducts, no_show_deducts) on public.trainers to authenticated;

-- A cancelled session records whether the client cancelled late.
alter table public.training_sessions
  add column late_cancellation boolean not null default false;
comment on column public.training_sessions.late_cancellation is 'Client cancelled inside the late-cancellation window. Only meaningful when cancelled_by = client.';

grant insert (late_cancellation), update (late_cancellation) on public.training_sessions to authenticated;

-- Same as before, and also clears the late flag when it no longer applies.
create or replace function private.stamp_session_cancellation() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'cancelled' then
    new.cancelled_at := coalesce(new.cancelled_at, now());
    new.cancelled_by := coalesce(new.cancelled_by, 'trainer');
  else
    new.cancelled_at := null;
    new.cancelled_by := null;
  end if;
  if new.cancelled_by is distinct from 'client' then
    new.late_cancellation := false;
  end if;
  return new;
end $$;

drop trigger training_sessions_stamp_cancellation on public.training_sessions;
create trigger training_sessions_stamp_cancellation
  before insert or update of status, cancelled_by, late_cancellation on public.training_sessions
  for each row execute function private.stamp_session_cancellation();

-- -----------------------------------------------------------------------------
-- Code lists
-- -----------------------------------------------------------------------------
create type public.package_transaction_kind as enum (
  'purchase',          -- +N when the membership is sold
  'session_used',      -- -1 for a session (completed, no-show, late cancellation)
  'session_returned',  -- +1 undoes an earlier session_used for the same session
  'adjustment',        -- manual +/-N by the trainer, note required
  'expiry_change',     -- 0 sessions; old and new expiry date
  'cancellation'       -- 0 sessions; the membership was cancelled
);

-- -----------------------------------------------------------------------------
-- package_templates
-- -----------------------------------------------------------------------------
create table public.package_templates (
  id             uuid primary key default gen_random_uuid(),
  trainer_id     uuid not null references public.trainers (id) on delete cascade,
  name           text not null check (length(trim(name)) > 0),
  session_count  int  not null check (session_count between 1 and 1000),
  validity_days  int  check (validity_days between 1 and 3650),   -- empty = never expires
  price          numeric(10,2) check (price >= 0),
  currency       char(3) not null default 'CZK',
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (trainer_id, id)
);
comment on table public.package_templates is 'Reusable membership definition. Archived (is_active = false) instead of deleted once used.';

create trigger package_templates_updated_at before update on public.package_templates
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- client_packages: one membership sold to one client
-- -----------------------------------------------------------------------------
create table public.client_packages (
  id             uuid primary key default gen_random_uuid(),
  trainer_id     uuid not null references public.trainers (id) on delete cascade,
  client_id      uuid not null,
  template_id    uuid,
  name           text not null check (length(trim(name)) > 0),
  session_count  int  not null check (session_count between 1 and 1000),
  price          numeric(10,2) check (price >= 0),
  currency       char(3) not null default 'CZK',
  purchased_on   date not null,                -- valid from this day
  expires_on     date,                         -- last valid day; empty = never
  note           text,
  cancelled_at   timestamptz,
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (trainer_id, id),
  unique (trainer_id, client_id, id),
  foreign key (trainer_id, client_id)   references public.clients (trainer_id, id),
  foreign key (trainer_id, template_id) references public.package_templates (trainer_id, id),
  check (expires_on is null or expires_on >= purchased_on)
);
create index client_packages_client_idx on public.client_packages (client_id, expires_on);
comment on table public.client_packages is 'A membership sold to a client: a copy of the template at the time of sale. Balance lives in package_transactions. Changed only through functions.';
comment on column public.client_packages.session_count is 'Sessions bought. The balance is the sum of package_transactions.';
comment on column public.client_packages.expires_on is 'Current expiry. Every change is recorded in package_transactions (expiry_change).';

create trigger client_packages_updated_at before update on public.client_packages
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- package_transactions: the session-balance ledger (append-only)
-- -----------------------------------------------------------------------------
create table public.package_transactions (
  id                   uuid primary key default gen_random_uuid(),
  trainer_id           uuid not null references public.trainers (id) on delete cascade,
  client_id            uuid not null,
  client_package_id    uuid not null,
  kind                 public.package_transaction_kind not null,
  sessions_delta       int not null,
  session_id           uuid,
  session_status       public.session_status,   -- snapshot: why the session was used
  previous_expires_on  date,
  new_expires_on       date,
  note                 text,
  created_by           uuid references auth.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  foreign key (trainer_id, client_id, client_package_id) references public.client_packages (trainer_id, client_id, id),
  foreign key (trainer_id, session_id) references public.training_sessions (trainer_id, id),
  check (case kind
    when 'purchase'         then sessions_delta > 0  and session_id is null
    when 'session_used'     then sessions_delta = -1 and session_id is not null
    when 'session_returned' then sessions_delta = 1  and session_id is not null
    when 'adjustment'       then sessions_delta <> 0 and session_id is null and length(trim(note)) > 0
    when 'expiry_change'    then sessions_delta = 0  and session_id is null
                                 and previous_expires_on is distinct from new_expires_on
    when 'cancellation'     then sessions_delta = 0  and session_id is null
  end)
);
create index package_transactions_package_idx on public.package_transactions (client_package_id, created_at);
create index package_transactions_session_idx on public.package_transactions (session_id) where session_id is not null;
create index package_transactions_client_idx  on public.package_transactions (client_id, created_at desc);
comment on table public.package_transactions is 'Session-balance ledger. Append-only: corrections are new rows. Balance = sum(sessions_delta).';

create function private.forbid_ledger_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Ledger rows cannot be changed; add a correcting row instead'
    using errcode = '42501';
end $$;

create trigger package_transactions_append_only
  before update on public.package_transactions
  for each row execute function private.forbid_ledger_change();

-- -----------------------------------------------------------------------------
-- Balance and state per membership (computed, never stored)
-- -----------------------------------------------------------------------------
create view public.client_package_balances with (security_invoker = true) as
select
  p.id, p.trainer_id, p.client_id, p.template_id, p.name, p.session_count,
  p.price, p.currency, p.purchased_on, p.expires_on, p.cancelled_at, p.note, p.created_at,
  coalesce(l.used, 0)      as sessions_used,
  coalesce(l.adjusted, 0)  as sessions_adjusted,
  coalesce(l.balance, 0)   as sessions_left,
  case
    when p.cancelled_at is not null                       then 'cancelled'
    when p.expires_on < (now() at time zone tr.timezone)::date then 'expired'
    when coalesce(l.balance, 0) <= 0                      then 'used_up'
    when p.purchased_on > (now() at time zone tr.timezone)::date then 'upcoming'
    else 'active'
  end                      as state
from public.client_packages p
join public.trainers tr on tr.id = p.trainer_id
left join lateral (
  select
    -sum(t.sessions_delta) filter (where t.kind in ('session_used', 'session_returned')) as used,
    sum(t.sessions_delta)  filter (where t.kind = 'adjustment')                         as adjusted,
    sum(t.sessions_delta)                                                               as balance
  from public.package_transactions t
  where t.client_package_id = p.id
) l on true;
comment on view public.client_package_balances is
  'Membership with sessions used, left and state (active, upcoming, used_up, expired, cancelled). Read rules of the underlying tables apply.';

-- -----------------------------------------------------------------------------
-- Security
-- -----------------------------------------------------------------------------
alter table public.package_templates    enable row level security;
alter table public.client_packages      enable row level security;
alter table public.package_transactions enable row level security;

-- Templates: trainer only (clients see the copy on their membership).
create policy package_templates_trainer_select on public.package_templates for select to authenticated
  using (trainer_id = (select private.current_trainer_id()));
create policy package_templates_trainer_insert on public.package_templates for insert to authenticated
  with check (trainer_id = (select private.current_trainer_id()));
create policy package_templates_trainer_update on public.package_templates for update to authenticated
  using (trainer_id = (select private.current_trainer_id()))
  with check (trainer_id = (select private.current_trainer_id()));

-- Memberships and ledger: read-only for both sides; changes go through functions.
create policy client_packages_trainer_select on public.client_packages for select to authenticated
  using (trainer_id = (select private.current_trainer_id()));
create policy client_packages_client_select on public.client_packages for select to authenticated
  using (client_id in (select private.current_client_ids()));
create policy package_transactions_trainer_select on public.package_transactions for select to authenticated
  using (trainer_id = (select private.current_trainer_id()));
create policy package_transactions_client_select on public.package_transactions for select to authenticated
  using (client_id in (select private.current_client_ids()));

grant select on public.package_templates to authenticated;
grant insert (trainer_id, name, session_count, validity_days, price, currency, is_active),
      update (name, session_count, validity_days, price, currency, is_active)
  on public.package_templates to authenticated;
grant select on public.client_packages         to authenticated;
grant select on public.package_transactions    to authenticated;
grant select on public.client_package_balances to authenticated;
grant all on public.package_templates, public.client_packages, public.package_transactions,
             public.client_package_balances to service_role;

-- =============================================================================
-- Internal helpers
-- =============================================================================

-- Serialises balance changes for one client, so two simultaneous updates can
-- never use the last session twice.
create function private.lock_client_packages(p_client_id uuid) returns void
language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('client-packages:' || p_client_id::text, 0));
$$;

create function private.package_balance(p_package_id uuid) returns int
language sql stable set search_path = '' as $$
  select coalesce(sum(sessions_delta), 0)::int
    from public.package_transactions where client_package_id = p_package_id;
$$;

-- Does this session (in its current state) use a membership session?
create function private.session_deducts(s public.training_sessions) returns boolean
language sql stable set search_path = '' as $$
  select case s.status
    when 'completed' then true
    when 'no_show'   then t.no_show_deducts
    when 'cancelled' then s.cancelled_by = 'client' and s.late_cancellation and t.late_cancel_deducts
    else false
  end
  from public.trainers t where t.id = s.trainer_id;
$$;

-- The membership a session currently uses, if any.
create function private.session_package(p_session_id uuid) returns uuid
language sql stable set search_path = '' as $$
  select client_package_id
    from public.package_transactions
   where session_id = p_session_id
   group by client_package_id
  having sum(sessions_delta) < 0
   limit 1;
$$;

-- Default choice: valid on the session's day, sessions left, expires first.
create function private.pick_package(s public.training_sessions) returns uuid
language sql stable set search_path = '' as $$
  select p.id
    from public.client_packages p
    join public.trainers tr on tr.id = p.trainer_id
   where p.trainer_id = s.trainer_id
     and p.client_id = s.client_id
     and p.cancelled_at is null
     and p.purchased_on <= (s.starts_at at time zone tr.timezone)::date
     and (p.expires_on is null or p.expires_on >= (s.starts_at at time zone tr.timezone)::date)
     and private.package_balance(p.id) > 0
   order by p.expires_on nulls last, p.purchased_on, p.created_at
   limit 1;
$$;

-- Keep the ledger in step with the session: use one session when it starts to
-- count, give it back when it stops counting (or moves to another client).
create function private.sync_session_deduction() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_should  boolean := coalesce(private.session_deducts(new), false);
  v_current uuid;
  v_owner   uuid;
  v_pick    uuid;
begin
  perform private.lock_client_packages(new.client_id);
  if tg_op = 'UPDATE' and old.client_id <> new.client_id then
    perform private.lock_client_packages(old.client_id);
  end if;

  v_current := private.session_package(new.id);
  if v_current is not null then
    select client_id into v_owner from public.client_packages where id = v_current;
  end if;

  if v_current is not null and (not v_should or v_owner <> new.client_id) then
    insert into public.package_transactions
      (trainer_id, client_id, client_package_id, kind, sessions_delta, session_id, session_status, created_by)
    values
      (new.trainer_id, v_owner, v_current, 'session_returned', 1, new.id, new.status, auth.uid());
    v_current := null;
  end if;

  if v_should and v_current is null then
    v_pick := private.pick_package(new);
    if v_pick is not null then
      insert into public.package_transactions
        (trainer_id, client_id, client_package_id, kind, sessions_delta, session_id, session_status, created_by)
      values
        (new.trainer_id, new.client_id, v_pick, 'session_used', -1, new.id, new.status, auth.uid());
    end if;
  end if;
  return null;
end $$;

create trigger training_sessions_sync_deduction
  after insert or update of status, cancelled_by, late_cancellation, client_id on public.training_sessions
  for each row execute function private.sync_session_deduction();

-- =============================================================================
-- Trainer functions
-- =============================================================================

-- Sell a membership to a client. Values left empty come from the template.
-- Returns the new membership id.
create function public.assign_client_package(
  p_client_id      uuid,
  p_template_id    uuid,
  p_purchased_on   date    default null,
  p_session_count  int     default null,
  p_expires_on     date    default null,
  p_price          numeric default null,
  p_note           text    default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_trainer   uuid := private.current_trainer_id();
  v_tpl       public.package_templates;
  v_client    public.clients;
  v_day       date;
  v_count     int;
  v_expires   date;
  v_id        uuid;
begin
  select * into v_client from public.clients where id = p_client_id and trainer_id = v_trainer;
  if not found then
    raise exception 'Client not found' using errcode = '42501';
  end if;
  select * into v_tpl from public.package_templates where id = p_template_id and trainer_id = v_trainer;
  if not found then
    raise exception 'Membership template not found' using errcode = '22023';
  end if;

  v_day     := coalesce(p_purchased_on, (now() at time zone (select timezone from public.trainers where id = v_trainer))::date);
  v_count   := coalesce(p_session_count, v_tpl.session_count);
  v_expires := coalesce(p_expires_on, v_day + v_tpl.validity_days - 1);   -- null validity = never
  if v_count < 1 or v_count > 1000 then
    raise exception 'Number of sessions must be 1 to 1000' using errcode = '22023';
  end if;
  if v_expires < v_day then
    raise exception 'Expiry date must not be before the start date' using errcode = '22023';
  end if;

  perform private.lock_client_packages(p_client_id);
  insert into public.client_packages
    (trainer_id, client_id, template_id, name, session_count, price, currency, purchased_on, expires_on, note, created_by)
  values
    (v_trainer, p_client_id, v_tpl.id, v_tpl.name, v_count, coalesce(p_price, v_tpl.price), v_tpl.currency,
     v_day, v_expires, nullif(trim(p_note), ''), auth.uid())
  returning id into v_id;

  insert into public.package_transactions
    (trainer_id, client_id, client_package_id, kind, sessions_delta, new_expires_on, created_by)
  values
    (v_trainer, p_client_id, v_id, 'purchase', v_count, v_expires, auth.uid());
  return v_id;
end $$;

-- Locks and returns one of the caller's memberships.
create function private.my_package_for_update(p_package_id uuid) returns public.client_packages
language plpgsql security definer set search_path = '' as $$
declare v_pkg public.client_packages;
begin
  select * into v_pkg from public.client_packages
   where id = p_package_id and trainer_id = private.current_trainer_id();
  if not found then
    raise exception 'Membership not found' using errcode = '42501';
  end if;
  perform private.lock_client_packages(v_pkg.client_id);
  return v_pkg;
end $$;

-- Add or remove sessions by hand. A note is required.
create function public.adjust_client_package(p_package_id uuid, p_sessions int, p_note text)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_pkg public.client_packages := private.my_package_for_update(p_package_id);
begin
  if coalesce(p_sessions, 0) = 0 then
    raise exception 'Enter a number of sessions other than zero' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_note, ''))) = 0 then
    raise exception 'A note is required for an adjustment' using errcode = '22023';
  end if;
  if private.package_balance(v_pkg.id) + p_sessions < 0 then
    raise exception 'Balance cannot go below zero' using errcode = '22023';
  end if;
  insert into public.package_transactions
    (trainer_id, client_id, client_package_id, kind, sessions_delta, note, created_by)
  values
    (v_pkg.trainer_id, v_pkg.client_id, v_pkg.id, 'adjustment', p_sessions, trim(p_note), auth.uid());
end $$;

-- Extend (or shorten) a membership. Null = never expires.
create function public.change_client_package_expiry(p_package_id uuid, p_expires_on date, p_note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_pkg public.client_packages := private.my_package_for_update(p_package_id);
begin
  if p_expires_on is not distinct from v_pkg.expires_on then
    return;
  end if;
  if p_expires_on < v_pkg.purchased_on then
    raise exception 'Expiry date must not be before the start date' using errcode = '22023';
  end if;
  update public.client_packages set expires_on = p_expires_on where id = v_pkg.id;
  insert into public.package_transactions
    (trainer_id, client_id, client_package_id, kind, sessions_delta, previous_expires_on, new_expires_on, note, created_by)
  values
    (v_pkg.trainer_id, v_pkg.client_id, v_pkg.id, 'expiry_change', 0, v_pkg.expires_on, p_expires_on,
     nullif(trim(p_note), ''), auth.uid());
end $$;

-- Cancel a membership (e.g. sold by mistake). Past sessions stay recorded;
-- it is no longer used for new ones.
create function public.cancel_client_package(p_package_id uuid, p_note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_pkg public.client_packages := private.my_package_for_update(p_package_id);
begin
  if v_pkg.cancelled_at is not null then
    return;
  end if;
  update public.client_packages set cancelled_at = now() where id = v_pkg.id;
  insert into public.package_transactions
    (trainer_id, client_id, client_package_id, kind, sessions_delta, note, created_by)
  values
    (v_pkg.trainer_id, v_pkg.client_id, v_pkg.id, 'cancellation', 0, nullif(trim(p_note), ''), auth.uid());
end $$;

-- Choose which membership a session uses (null = none, leave it not covered).
create function public.set_session_package(p_session_id uuid, p_package_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_session public.training_sessions;
  v_current uuid;
  v_pkg     public.client_packages;
begin
  select * into v_session from public.training_sessions
   where id = p_session_id and trainer_id = private.current_trainer_id();
  if not found then
    raise exception 'Session not found' using errcode = '42501';
  end if;
  if not coalesce(private.session_deducts(v_session), false) then
    raise exception 'This session does not use a membership' using errcode = '22023';
  end if;
  perform private.lock_client_packages(v_session.client_id);

  v_current := private.session_package(p_session_id);
  if v_current is not distinct from p_package_id then
    return;
  end if;

  if p_package_id is not null then
    select * into v_pkg from public.client_packages
     where id = p_package_id and trainer_id = v_session.trainer_id and client_id = v_session.client_id;
    if not found then
      raise exception 'Membership not found' using errcode = '42501';
    end if;
    if v_pkg.cancelled_at is not null then
      raise exception 'This membership is cancelled' using errcode = '22023';
    end if;
    if private.package_balance(v_pkg.id) <= 0 then
      raise exception 'This membership has no sessions left' using errcode = '22023';
    end if;
  end if;

  if v_current is not null then
    insert into public.package_transactions
      (trainer_id, client_id, client_package_id, kind, sessions_delta, session_id, session_status, note, created_by)
    values
      (v_session.trainer_id, v_session.client_id, v_current, 'session_returned', 1, v_session.id, v_session.status,
       'Moved by trainer', auth.uid());
  end if;
  if p_package_id is not null then
    insert into public.package_transactions
      (trainer_id, client_id, client_package_id, kind, sessions_delta, session_id, session_status, note, created_by)
    values
      (v_session.trainer_id, v_session.client_id, p_package_id, 'session_used', -1, v_session.id, v_session.status,
       'Chosen by trainer', auth.uid());
  end if;
end $$;

-- =============================================================================
-- Function privileges
-- =============================================================================
revoke execute on all functions in schema public  from public, anon;
revoke execute on all functions in schema private from public, anon;

grant execute on function public.assign_client_package(uuid, uuid, date, int, date, numeric, text) to authenticated;
grant execute on function public.adjust_client_package(uuid, int, text)                            to authenticated;
grant execute on function public.change_client_package_expiry(uuid, date, text)                    to authenticated;
grant execute on function public.cancel_client_package(uuid, text)                                 to authenticated;
grant execute on function public.set_session_package(uuid, uuid)                                   to authenticated;
