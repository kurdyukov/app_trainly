-- =============================================================================
-- Trainly: tell the client when the trainer moves a session
--
-- The trainer moves sessions directly (session page, calendar grid drag,
-- "This and following" on a permanent session). No approval from the client.
-- This migration makes sure the client hears about it:
--
--   client_notifications   one row per moved session, shown in the client's
--                          app until they tap "Got it". Built so email and
--                          push can later send from the same rows.
--
-- How it works
--   * A trigger on training_sessions writes the notice whenever an upcoming,
--     confirmed session gets a new start or end, whatever moved it (the app,
--     a series change, a future import).
--   * Not when the client asked for it: a move that comes from approving the
--     client's own move request is already shown to them as "approved".
--   * Moved twice before the client looked: still one notice, from the
--     original time to the latest. Moved back to where it was (e.g. "Undo"):
--     the notice disappears.
--   * A series change ("This and following") stamps every notice with the new
--     series, so the app can show them as one message.
--   * A pending move request of the client for that session is closed: the
--     trainer has decided the time. The client can ask again.
--   * Clients without an app login (not invited yet) get no notices.
-- =============================================================================

create table public.client_notifications (
  id              uuid primary key default gen_random_uuid(),
  trainer_id      uuid not null references public.trainers (id) on delete cascade,
  client_id       uuid not null,
  kind            text not null default 'session_moved' check (kind in ('session_moved')),
  session_id      uuid not null,
  series_id       uuid,                    -- set when a permanent-session change moved it
  old_starts_at   timestamptz not null,
  old_ends_at     timestamptz not null,
  new_starts_at   timestamptz not null,
  new_ends_at     timestamptz not null,
  created_at      timestamptz not null default now(),
  read_at         timestamptz,
  foreign key (trainer_id, client_id)  references public.clients (trainer_id, id) on delete cascade,
  foreign key (trainer_id, session_id) references public.training_sessions (trainer_id, id) on delete cascade
);
create index client_notifications_unread_idx on public.client_notifications (client_id, created_at desc) where read_at is null;
-- At most one unread "moved" notice per session.
create unique index client_notifications_one_open_uq on public.client_notifications (session_id)
  where read_at is null and kind = 'session_moved';
comment on table public.client_notifications is
  'Things the client should know, shown in the client app until read. Written by triggers only.';

-- -----------------------------------------------------------------------------
-- The trigger
-- -----------------------------------------------------------------------------
create function private.notify_session_moved() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_series uuid := case when coalesce(current_setting('trainly.series_op', true), '') = 'on'
                        then new.series_id end;
  v_open   public.client_notifications;
begin
  -- The client's own move request was just approved: they know already.
  if exists (
    select 1 from public.booking_requests r
     where r.session_id = new.id and r.kind = 'change'
       and r.status = 'approved' and r.decided_at = now()
  ) then
    delete from public.client_notifications
     where session_id = new.id and kind = 'session_moved' and read_at is null;
    return null;
  end if;

  if new.status <> 'confirmed' or new.starts_at <= now() then
    return null;
  end if;

  -- The trainer has decided the time: close the client's pending move request.
  update public.booking_requests
     set status = 'rejected', decided_at = now(), decided_by = auth.uid()
   where session_id = new.id and kind = 'change' and status = 'pending';

  if not exists (select 1 from public.clients c where c.id = new.client_id and c.user_id is not null) then
    return null;
  end if;

  select * into v_open from public.client_notifications
   where session_id = new.id and kind = 'session_moved' and read_at is null
   for update;

  if not found then
    insert into public.client_notifications
      (trainer_id, client_id, session_id, series_id, old_starts_at, old_ends_at, new_starts_at, new_ends_at)
    values
      (new.trainer_id, new.client_id, new.id, v_series, old.starts_at, old.ends_at, new.starts_at, new.ends_at);
  elsif v_open.old_starts_at = new.starts_at and v_open.old_ends_at = new.ends_at then
    delete from public.client_notifications where id = v_open.id;   -- back where it was
  else
    update public.client_notifications
       set new_starts_at = new.starts_at, new_ends_at = new.ends_at,
           series_id = v_series, created_at = now()
     where id = v_open.id;
  end if;
  return null;
end $$;

create trigger training_sessions_notify_moved
  after update of starts_at, ends_at on public.training_sessions
  for each row when ((old.starts_at, old.ends_at) is distinct from (new.starts_at, new.ends_at))
  execute function private.notify_session_moved();

-- -----------------------------------------------------------------------------
-- Client: mark notices as read ("Got it"). Empty list = all of them.
-- -----------------------------------------------------------------------------
create function public.mark_notifications_read(p_ids uuid[] default null) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_count int;
begin
  update public.client_notifications
     set read_at = now()
   where read_at is null
     and client_id in (select private.current_client_ids())
     and (p_ids is null or id = any (p_ids));
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- -----------------------------------------------------------------------------
-- Security: both sides read; nobody writes directly
-- -----------------------------------------------------------------------------
alter table public.client_notifications enable row level security;

create policy client_notifications_client_select on public.client_notifications for select to authenticated
  using (client_id in (select private.current_client_ids()));
create policy client_notifications_trainer_select on public.client_notifications for select to authenticated
  using (trainer_id = (select private.current_trainer_id()));

grant select on public.client_notifications to authenticated;
grant all    on public.client_notifications to service_role;

revoke execute on function public.mark_notifications_read(uuid[]) from public, anon;
revoke execute on function private.notify_session_moved()       from public, anon;
grant  execute on function public.mark_notifications_read(uuid[]) to authenticated;
