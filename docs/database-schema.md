# Trainly database: prototype schema

Migration: [`supabase/migrations/20261209230000_prototype_core_schema.sql`](../supabase/migrations/20261209230000_prototype_core_schema.sql)

Scope is the prototype loop: trainers, clients, calendar, booking. Memberships, payments and workouts come next and attach to these tables (see the last section).

## Decisions taken

| Topic | Decision |
|---|---|
| Tenancy | Every business table has `trainer_id`. A trainer's workspace is everything with their `trainer_id`. |
| Time | Moments are stored as `timestamptz` (absolute instants, shown in UTC in the database). Working hours are stored as local clock times and read in the trainer's timezone, default `Europe/Prague`, so daylight-saving changes are handled. |
| Language | Prototype is English. `profiles.locale`, `trainers.default_locale` and `clients.preferred_locale` accept `en`, `ru`, `cs`. Status values are stable English codes that the app translates. Text that trainers type (training type names, notes) is stored as written. |
| Booking hold | A pending request holds its slot for `trainers.request_hold_hours`, default **24**, but never past the slot's own start time. |
| Booking mode | `manual` (trainer approves) is the default; `automatic` confirms at once. A client's move always needs the trainer's approval. The trainer moves sessions directly, and the client gets an in-app notice (`client_notifications`). |
| Client writes | Clients only read tables. Booking, change requests, withdrawing and accepting an invite go through database functions that check all rules in one transaction. |
| History | Sessions cannot be deleted, only cancelled. Requests keep their decision, who decided and when, and change requests keep the original time. |

## Tables

```mermaid
erDiagram
  auth_users ||--|| profiles : "has"
  auth_users ||--o| trainers : "owns workspace"
  auth_users ||--o{ clients : "linked after invite"
  trainers ||--o{ clients : ""
  trainers ||--o{ training_types : ""
  trainers ||--o{ availability_rules : ""
  trainers ||--o{ blocked_periods : ""
  trainers ||--o{ training_sessions : ""
  clients ||--o{ client_notes : ""
  clients ||--o{ training_sessions : ""
  clients ||--o{ booking_requests : ""
  training_sessions ||--o{ booking_requests : "change requests"
  training_types |o--o{ training_sessions : ""
```

| Table | One row is | Key columns |
|---|---|---|
| `profiles` | A login's personal settings | `user_id` (= login), `full_name`, `locale`. Created automatically at sign-up. |
| `trainers` | A trainer workspace and its booking rules | `user_id` (unique), `timezone`, `booking_mode`, `default_session_minutes` (60), `buffer_minutes` (0), `slot_interval_minutes` (30), `min_booking_notice_minutes` (120), `max_booking_horizon_days` (60), `request_hold_hours` (24), `currency` (CZK) |
| `clients` | A client card in one trainer's workspace. This is also the trainer-client relationship. | `trainer_id`, `user_id` (empty until the client accepts the invite), `full_name`, `email`, `phone`, `status` (active / inactive). Unique per trainer: login, email. |
| `client_notes` | A private trainer note about a client | `trainer_id`, `client_id`, `body` |
| `training_types` | A kind of session, e.g. "Personal training 60 min" | `trainer_id`, `name`, `duration_minutes`, `is_active` |
| `availability_rules` | Recurring working hours for one weekday | `weekday` (1 = Monday), `start_time`, `end_time`, optional `valid_from` / `valid_to` |
| `blocked_periods` | Holiday, break or other unavailable time | `starts_at`, `ends_at`, `reason` (trainer only) |
| `training_sessions` | An official appointment | `client_id`, `training_type_id`, `starts_at`, `ends_at`, `status` (confirmed, completed, cancelled, no_show), `origin` (trainer, client_auto_booking, request_approval), cancellation fields |
| `booking_requests` | A client's request for a new session or to move one | `kind` (new / change), `session_id` (for change), `requested_starts_at/ends_at`, `original_starts_at/ends_at`, `status` (pending, approved, rejected, expired, withdrawn), `expires_at`, `decided_at`, `decided_by`, `resulting_session_id` |

**Why `clients` instead of a separate `trainer_clients` table.** The spec lists both. Here the client card belongs to one workspace, so a trainer can edit name, phone and notes without affecting another trainer. When the same person later trains with two trainers, they get two cards linked to the same login (`user_id`), and each trainer sees only their own card. That is the many-to-many relationship, with the card as the bridge row.

**Cross-tenant safety in the keys.** Child tables reference their parent with `(trainer_id, id)` composite foreign keys. A session cannot point at another trainer's client or training type even if application code has a bug.

## Double-booking protection

All enforced in the database, also when two people press "Book" at the same moment (tested with simultaneous transactions):

1. **Sessions vs sessions:** an exclusion constraint forbids two non-cancelled sessions of the same trainer overlapping in time.
2. **Requests vs requests:** an exclusion constraint forbids two pending requests of the same trainer overlapping.
3. **Sessions vs pending requests:** triggers on both tables take a per-trainer lock and check the other table. A change request may overlap its own session (moving 10:00 to 10:30 is allowed).
4. **One pending change per session:** a partial unique index.
5. **Client bookings additionally** must fit inside working hours, avoid blocked periods, keep the buffer around other sessions, and respect minimum notice and maximum horizon.

Expired holds are switched to `expired` automatically before every booking check, so a stale request never blocks a slot.

## Who sees what (Row Level Security)

Logged-out visitors get nothing.

| Table | Trainer (owner) | Client |
|---|---|---|
| `profiles` | own row | own row |
| `trainers` | read, create own, edit own | read their trainer(s), while active |
| `clients` | full control of own workspace's cards (not the login link or invite fields) | read own card only |
| `client_notes` | full control | none |
| `session_private_notes` | full control | none |
| `training_types` | full control | read active types of their trainer |
| `availability_rules`, `blocked_periods` | full control | none: clients see free slots only, through `get_available_slots`, without reasons |
| `training_sessions` | read, create, edit; no delete | read own sessions only |
| `booking_requests` | read; decide through functions | read own requests only |

## Functions the app calls

| Function | Who | What it does |
|---|---|---|
| `get_available_slots(trainer, from, to, type?, session_to_move?)` | trainer or their client | Free start times, max 62 days per call |
| `create_client_invite(client, days?)` | trainer | Returns a one-time token for the invite link (only a hash is stored), valid 14 days by default |
| `accept_client_invite(token)` | new client, logged in | Links the login to the client card |
| `request_booking(trainer, start, type?, note?)` | client | Automatic mode: creates the session. Manual mode: creates a pending request that holds the slot. |
| `request_session_change(session, new_start, note?)` | client | Pending change request; session stays as is |
| `withdraw_booking_request(request)` | client | Withdraws own pending request |
| `approve_booking_request(request, note?)` | trainer | Creates the session, or moves it, in one transaction |
| `reject_booking_request(request, note?)` | trainer | Rejects; slot is freed |

Cancelling a session is a normal update (`status = 'cancelled'`); any pending change request for it is closed automatically.

## Memberships and session balances

Migration: [`supabase/migrations/20261210010000_memberships.sql`](../supabase/migrations/20261210010000_memberships.sql)

### Rules (agreed defaults)

| Topic | Rule |
|---|---|
| Booking | Never deducts. |
| Completed session | Deducts one session. |
| No-show | Deducts one session if `trainers.no_show_deducts` (default yes). |
| Cancellation by the client | Late if less than `trainers.late_cancel_hours` (default **24**) before the start. A late one deducts if `trainers.late_cancel_deducts` (default yes). The trainer records who cancelled and whether it was late; the app pre-ticks "late" from the window. |
| Cancellation by the trainer | Never deducts. |
| Which membership | Among memberships valid on the session's day (start date to expiry, not cancelled, sessions left), the one that **expires first**. The trainer can pick another one, or none, per session. |
| Nothing covers it | Nothing is deducted and the session shows as "not covered". Balances never go below zero. The payments step will charge for these. |
| Expiry | Unused sessions expire with the membership (shown as "expired unused", no ledger row needed). The trainer can change the expiry date; old and new date are kept in the ledger. |
| Corrections | Setting a session back from done to confirmed returns its session. Manual adjustments need a reason. Nothing in the ledger is ever edited or deleted. |

### Tables

```mermaid
erDiagram
  trainers ||--o{ package_templates : ""
  clients ||--o{ client_packages : ""
  package_templates |o--o{ client_packages : "copied at sale"
  client_packages ||--o{ package_transactions : "ledger"
  training_sessions |o--o{ package_transactions : "session used / returned"
```

| Table | One row is | Key columns |
|---|---|---|
| `package_templates` | A membership the trainer sells | `name`, `session_count`, `validity_days` (empty = never expires), `price`, `currency`, `is_active`. Archived, never deleted. |
| `client_packages` | A membership sold to one client | `client_id`, `template_id`, a copy of `name`, `session_count`, `price`, `currency`; `purchased_on` (valid from), `expires_on` (last valid day, empty = never), `note`, `cancelled_at`, `created_by` |
| `package_transactions` | One change to a membership (append-only ledger) | `kind`, `sessions_delta`, `session_id`, `session_status` (snapshot), `previous_expires_on` / `new_expires_on`, `note`, `created_by`, `created_at` |

Ledger kinds:

| `kind` | Sessions | When |
|---|---|---|
| `purchase` | +N | Membership sold |
| `session_used` | −1 | A session starts to count (done, no-show, late cancellation) |
| `session_returned` | +1 | It stops counting, moves to another membership or another client |
| `adjustment` | ±N, reason required | Manual correction by the trainer |
| `expiry_change` | 0 | Expiry date changed; keeps old and new date |
| `cancellation` | 0 | Membership cancelled (e.g. sold by mistake) |

The view **`client_package_balances`** adds, per membership: `sessions_used`, `sessions_adjusted`, `sessions_left` (= sum of the ledger) and `state`: `active`, `upcoming` (starts later), `used_up`, `expired`, `cancelled`. Nothing is stored as a running total.

**How deductions happen.** A database trigger on `training_sessions` watches status, who cancelled, the late flag and the client. Whatever path changes a session (the app, a function, a future import), the ledger follows. A per-client lock makes two simultaneous changes queue, so the last session can't be used twice.

**Keys.** As elsewhere, children reference parents with `(trainer_id, …)` composite keys; the ledger references `(trainer_id, client_id, client_package_id)`, so a ledger row can't point at another client's membership.

### Who sees what

| Table | Trainer | Client |
|---|---|---|
| `package_templates` | read, create, edit (no delete) | none |
| `client_packages`, `package_transactions`, `client_package_balances` | read; change only through the functions below | read own only |

### Functions

| Function | Who | What it does |
|---|---|---|
| `assign_client_package(client, template, start?, sessions?, expires?, price?, note?)` | trainer | Sells a membership; empty values come from the template. Writes the `purchase` row. |
| `adjust_client_package(membership, ±sessions, reason)` | trainer | Manual adjustment; can't go below zero |
| `change_client_package_expiry(membership, date or null, note?)` | trainer | Extend or shorten; logged |
| `cancel_client_package(membership, note?)` | trainer | Stops using it for new sessions; history stays |
| `set_session_package(session, membership or null)` | trainer | Use a different membership (or none) for one session |

### Ready for payments

`client_packages` keeps the price and currency of the sale. The money ledger (see Payments and debts below) references `client_packages.id` for membership charges and `training_sessions.id` for sessions that are not covered. Payment status of a membership is derived from that ledger, so it is not a column here.

## Client information and notes

Migration: [`supabase/migrations/20261211010000_client_profile_and_notes.sql`](../supabase/migrations/20261211010000_client_profile_and_notes.sql)

| What | Where | Trainer | Client |
|---|---|---|---|
| Phone, email, birth date, goals, health and injuries, emergency contact | columns on `clients` | reads and edits | reads; edits phone, birth date, goals, health and emergency contact through `update_my_client_info()` |
| Start weight (kg), height (cm), target weight (kg) ([`20261216010000_client_body_basics.sql`](../supabase/migrations/20261216010000_client_body_basics.sql)) | columns on `clients` | reads and edits | reads; edits through `update_my_client_info()` |
| Private notes about the client (dated list) | `client_notes` | full control | never sees them |
| Session note for the client | `training_sessions.notes` | reads and edits | reads, in their session history |
| Private session note (one per session) | `session_private_notes` | full control | never sees it |

The private session note is a separate table because a client can read every column of their own sessions; Row Level Security works per row, so anything the client must not see cannot live on that row.

| Function | Who | What it does |
|---|---|---|
| `update_my_client_info(client, phone, birth_date, goals, health_notes, emergency_contact, start_weight_kg, height_cm, target_weight_kg)` | client | Updates only these fields of their own card. Empty text is stored as empty. |

The profile's stats row (sessions done, BMI, start weight) is computed in the app: BMI from start weight and height, sessions done as sessions marked completed plus confirmed sessions that are already over.

## Payments and debts

Migration: [`supabase/migrations/20261212010000_payments.sql`](../supabase/migrations/20261212010000_payments.sql)

A money ledger per client, separate from the session ledger. Nothing is processed online: the trainer records what the client owes (**charges**) and what they paid (**payments**: cash, bank transfer, card, other). Amounts are in the trainer's currency (CZK by default).

### Rules

| Topic | Rule |
|---|---|
| Membership sold | If its price is above zero, one charge for the price, dated the day of the sale. |
| Session not covered | A session that uses a session (done, no-show, late client cancellation, per the trainer's rules) but no membership covers it is charged `trainers.session_price`. No price set = no automatic charge; the trainer can charge it by hand from the session. |
| Session changes | If the session stops counting (set back to confirmed, trainer cancellation), gets covered by a membership, or moves to another client, its automatic charge is voided automatically (and re-made for the new client if needed). |
| Waiving | A charge the trainer voids by hand stays voided: the app does not create it again for that session. |
| Mistakes | Nothing is edited or deleted. A wrong charge or payment is voided with an optional reason; it stays in the history, crossed out, and no longer counts. |
| Balance | Live charges − live payments, per client and currency. Positive = the client owes; negative = paid in advance (credit). |
| Paid state of a charge | Payments pay off the oldest charges first. Each charge (and so each membership) is paid, partly paid or unpaid. |
| Membership cancelled | Its charge stays; the trainer waives it if the client should not pay. |

### Tables and views

| Name | One row is | Key columns |
|---|---|---|
| `trainers.session_price` | (column) | Price of a session no membership covers. Empty = charge by hand. |
| `money_transactions` | A charge or a payment (append-only) | `kind` (charge / payment), `amount` (always positive), `currency`, `occurred_on`, `source` (membership / session / manual, charges only), `method` (payments only), `client_package_id`, `session_id`, `description`, `note` (the client sees it), `is_auto`, `voided_at`, `voided_by`, `void_reason`, `auto_voided` |
| `client_money_balances` (view) | One client and currency | `charged`, `paid`, `balance`, `last_payment_on` |
| `money_charge_status` (view) | One live charge | `paid_amount`, `open_amount`, `state` (paid / partly_paid / unpaid) |

At most one live charge per session and per membership (partial unique indexes). The only change a row allows is being voided once, enforced by a trigger.

**How the automatic session charge stays in step.** A deferred trigger on `training_sessions` (status, who cancelled, late flag, client) and on `package_transactions` (rows for a session) re-checks the session at the end of the transaction, when both ledgers have settled. Moving a session from one membership to another therefore makes no charge-and-void noise.

### Who sees what

| Table / view | Trainer | Client |
|---|---|---|
| `money_transactions`, `client_money_balances`, `money_charge_status` | read; change only through the functions below | read own only |

### Functions

| Function | Who | What it does |
|---|---|---|
| `record_client_payment(client, amount, paid_on?, method?, note?)` | trainer | Records money received. Defaults: today, cash. |
| `add_client_charge(client, amount, description, charged_on?, session?, note?)` | trainer | Charges by hand: anything (description required) or a session (one live charge per session). |
| `void_money_transaction(entry, reason?)` | trainer | Voids a charge (waive) or a payment entered by mistake. |

## Permanent sessions and calendar links

Migration: `supabase/migrations/20261213010000_recurring_sessions.sql`.

A permanent session (`session_series`) is a client's regular slot: weekday, local start time and length, every 1 to 4 weeks, from a start date until stopped. It creates ordinary `training_sessions` rows, so booking rules, move requests, membership deductions and charges work unchanged.

### Rules

- Sessions exist 8 weeks ahead, and at least as far as clients can book (`max_booking_horizon_days` + 1), so a client can never book over a permanent slot.
- The window is topped up daily by pg_cron (job `trainly-top-up-series`, if pg_cron is available), and also when the trainer opens Today or Calendar, when a client opens Schedule or Book, and when a calendar app fetches a subscription link.
- A date that overlaps time off, another session or a pending request is not booked. It is listed as a conflict on the permanent session, retried at each top-up, and the trainer can try again, skip the date or book it at another time.
- `unique (series_id, series_date)`: a date that already had its session (moved, cancelled, done) is never created again.
- A one-off session of the same client at exactly the slot's time is taken into the series instead of booking a second one ("Repeat every week" on a session relies on this).
- A series session changed by itself (time, length, place; by the trainer or an approved move request) gets `series_detached = true`. Changes to the series leave it alone.
- "This and following" ends the series the day before and starts a new one (`previous_series_id`). Untouched future sessions move in place (same id, notes, requests). If the new time is taken, that session is cancelled by the trainer and listed as a conflict. Dates kept by hand are skipped by the new series.
- Stopping cancels the untouched future sessions as trainer cancellations, which never use a membership session.
- Booking never deducts a membership. The app shows "Membership covers 5 of the next 8 sessions", computed with the same pick rule as the ledger.

### Tables

| Table | What |
|---|---|
| `session_series` | The slot. Changed only through functions. |
| `session_series_exceptions` | Per series date: `conflict` (waiting for the trainer) or `skipped`. |
| `training_sessions.series_id / series_date / series_detached` | Which series made the session, the date it was planned for, changed on its own. |
| `calendar_feeds` | Secret subscription links (iCal): one for the trainer, one per client card. |

### Functions

| Function | Who | What it does |
|---|---|---|
| `create_series(client, starts_on, start_time, minutes, interval_weeks?, ends_on?, location?, notes?)` | trainer | Creates the slot (weekday of `starts_on`) and books the window. Returns created and conflict counts. |
| `change_series(series, from, shift_days, start_time, minutes, location?, notes?)` | trainer | This and following, from the first date on or after `from`. |
| `end_series(series, from, reason?)` | trainer | Stops it from that date. |
| `skip_series_date`, `retry_series_date`, `place_series_date` | trainer | Resolve a conflict date. |
| `cancel_sessions_in_time_off(blocked_period)` | trainer | Cancels confirmed sessions inside new time off. |
| `top_up_series(trainer?)` | trainer or their client | Fills the window if it is behind. |
| `reset_calendar_feed(client?)` | trainer, or a client for their own card | New subscription link; the old one stops working. |
| `calendar_feed(token)` | anyone with the link | The sessions for `/cal/<token>.ics`. |

## Not in the prototype yet

- Clients cancelling in the app. Today the trainer records the cancellation and who made it.
- A scheduled job to mark expired requests in the background (they are already expired on the next booking; the app can also call `expire_my_stale_requests()`).
- Notifications.

## Session moved by the trainer

Migration: [`supabase/migrations/20261214010000_session_moved_notices.sql`](../supabase/migrations/20261214010000_session_moved_notices.sql)

The trainer moves a session (or "this and following" of a permanent session) without asking the client. The client is told in their app.

| Table | One row is | Key columns |
|---|---|---|
| `client_notifications` | Something the client should know, shown until they tap "Got it" | `client_id`, `kind` (`session_moved`), `session_id`, `series_id` (set for a permanent-session change), `old_starts_at/ends_at`, `new_starts_at/ends_at`, `read_at` |

- Written by a trigger on `training_sessions` whenever an upcoming confirmed session gets a new start or end, whatever moved it.
- Not written when the move is the client's own approved move request, nor for clients without a login.
- Moved twice before the client looked: one notice from the original to the latest time. Moved back ("Undo"): the notice goes away.
- A pending move request of the client for that session is closed (rejected); they can ask again.
- Clients read their own rows and mark them read through `mark_notifications_read(ids?)`; the trainer can read their workspace's rows. Nobody writes directly.
- Email and push can later be sent from the same rows.

## One-time and membership sessions

Migration `20261215010000_session_booking_types.sql`. The trainer's "New session" flow books one of two kinds:

- **One-time session**: `training_sessions.price` is set. It never uses a membership. It is charged at that price as soon as it is booked (so it can be marked paid right away); the charge is voided automatically when the session is cancelled in a way that does not count (by the trainer, or by the client in time) and replaced when the price changes.
- **Membership session**: `training_sessions.client_package_id` is the membership chosen when booking. When the session counts, that membership is used first if it is still valid with sessions left; otherwise the usual rule applies (the one that expires first). Moving the session to another client clears it.

Sessions with neither (older ones, client bookings, permanent sessions) work as before.

### Functions

- `create_client_membership(client, name, session_count, purchased_on, expires_on, price, note)`: sell a membership typed in place, without a template. A price above zero is charged as usual.
- `book_session(client, starts_at, ends_at, location, notes, price, package_id, membership, paid_method, payment_note)`: books a session all or nothing: optionally creates the new membership (`membership` as JSON), inserts the session, and records a payment when `paid_method` is given (the session price or the new membership's price). The usual overlap, hours and time-off rules apply.

## Training plans, workout log and progress

Migration: [`supabase/migrations/20261217010000_training_plans.sql`](../supabase/migrations/20261217010000_training_plans.sql)

| Table | One row is | Key columns |
|---|---|---|
| `exercises` | An exercise in the library | `trainer_id` (empty = built-in, ~80 seeded with names in `name` / `name_cs` / `name_ru`), `muscle_group`, `kind` (weight_reps, reps, time). A trainer adds their own (one name, unique per trainer). |
| `training_plans` | A client's plan | `client_id`, `name`, `goal`, `is_active`, `started_on`, `ended_on`. One active plan per client; finished plans stay. |
| `plan_workouts` | A workout of a plan (A, B, C ...) | `plan_id`, `position`, `name`. Sessions go through them in order (the app picks the one after the last logged). |
| `plan_exercises` | An exercise in a plan workout | `exercise_id`, `position`, `target_sets`, `target_reps`, `target_weight` (kg), `target_seconds`, `note` (cue the client sees) |
| `session_workouts` | The workout logged in one session (at most one) | `session_id` (unique), `client_id` (must match the session), `plan_workout_id` (empty if deleted or no plan), `name` (kept from the plan workout) |
| `workout_entries` | An exercise done in that session | `exercise_id`, `position`, targets copied from the plan |
| `workout_sets` | One set | `set_no`, `weight_kg`, `reps`, `seconds`, `done`. Prefilled sets start as not done; only done sets count. |

View `exercise_progress` (reads with the caller's own rights): per session and exercise, `max_weight`, `reps_at_max`, `max_reps`, `max_seconds`, `volume` (kg × reps), `est_1rm` (Epley: weight × (1 + reps / 30)). Cancelled sessions are left out.

Functions (trainer only, one transaction each):

- `start_session_workout(session, plan_workout)` opens the log of a session. Each set is prefilled from the same set the client did last time for that exercise (else the last set of that time), reps from the plan, else the plan targets. Without a plan workout the log starts empty. Not for cancelled or no-show sessions.
- `add_workout_exercise(session_workout, exercise)` adds an exercise with 3 sets prefilled the same way.
- `copy_training_plan(plan, client)` copies a plan with its workouts and exercises as the client's new active plan (their current one is finished).

Who sees what: the trainer reads and changes everything in their workspace. The client reads their own plans, logs and progress (and their trainer's own exercises) and cannot change anything. Exercises of another trainer cannot be used in a plan or log.

### Training plan library

Migration: [`supabase/migrations/20261218010000_training_plan_library.sql`](../supabase/migrations/20261218010000_training_plan_library.sql)

A plan with an empty `client_id` is a plan in the trainer's library (Settings → Training plans), with any number of workouts. `copy_training_plan(plan, client)` assigns it: the client gets their own copy as their active plan (their previous one is finished), which the trainer can adjust without touching the library plan. `copy_training_plan(plan, null)` saves any plan into the library. Clients never see library plans, and a library workout cannot be logged in a session.
