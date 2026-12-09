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
| Booking mode | `manual` (trainer approves) is the default; `automatic` confirms at once. Moving a session always needs approval. |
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

## How memberships and payments will attach

- `package_templates` and `client_packages` reference `trainers` and `clients` with the same `(trainer_id, id)` keys.
- `package_transactions` (session balance ledger) records +N on purchase and -1 when a `training_sessions` row becomes `completed` (or a late cancellation by policy), referencing the session.
- `financial_transactions` and `payments` (money ledger) are separate and also reference sessions and packages. Balances are sums over the ledgers, never stored totals.
- The 20-active-clients limit for the subscription can be a check on `clients.status = 'active'` per trainer.

No change to the tables above is expected for that.

## Not in the prototype yet

- Client cancellation and late-cancellation rules (the spec leaves these open). Today only the trainer cancels.
- A scheduled job to mark expired requests in the background (they are already expired on the next booking; the app can also call `expire_my_stale_requests()`).
- Notifications.
