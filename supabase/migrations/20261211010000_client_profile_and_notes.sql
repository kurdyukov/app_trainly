-- =============================================================================
-- Trainly: client profile and notes
--
-- Adds
--   * Shared client information on the client card (clients table), seen by the
--     trainer and the client: birth date, goals, health and injuries, emergency
--     contact (phone and email were already there). The trainer edits it on the
--     client's page; the client edits it in their profile through
--     update_my_client_info(), which can change only these fields of their own
--     card.
--   * Private trainer notes about a client: the existing client_notes table
--     (trainer only, already behind Row Level Security), now with a length
--     limit.
--   * Notes on a training session:
--       training_sessions.notes   (existing) note the client sees
--       session_private_notes     (new) the trainer's private note, one per
--                                 session. A separate table, because a client
--                                 can read every column of their own sessions.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Shared client information (visible to the trainer and to the client)
-- -----------------------------------------------------------------------------
alter table public.clients
  add column birth_date        date check (birth_date between date '1900-01-01' and date '2100-01-01'),
  add column goals             text check (length(goals) <= 2000),
  add column health_notes      text check (length(health_notes) <= 2000),
  add column emergency_contact text check (length(emergency_contact) <= 200);
comment on column public.clients.birth_date        is 'Shared with the client.';
comment on column public.clients.goals             is 'Training goals. Shared with the client.';
comment on column public.clients.health_notes      is 'Health, injuries, limitations. Shared with the client; private notes belong in client_notes.';
comment on column public.clients.emergency_contact is 'Name and phone of someone to call. Shared with the client.';

grant insert (birth_date, goals, health_notes, emergency_contact) on public.clients to authenticated;
grant update (birth_date, goals, health_notes, emergency_contact) on public.clients to authenticated;

-- A client fills in their own information. Clients cannot update the clients
-- table directly (they could otherwise change their name, status or e-mail),
-- so this function writes exactly these fields of their own card.
create function public.update_my_client_info(
  p_client_id         uuid,
  p_phone             text,
  p_birth_date        date,
  p_goals             text,
  p_health_notes      text,
  p_emergency_contact text
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Login required' using errcode = '42501';
  end if;
  if p_birth_date is not null and (p_birth_date < date '1900-01-01' or p_birth_date > current_date) then
    raise exception 'Birth date is not valid' using errcode = '22023';
  end if;

  update public.clients
     set phone             = nullif(trim(p_phone), ''),
         birth_date        = p_birth_date,
         goals             = nullif(trim(p_goals), ''),
         health_notes      = nullif(trim(p_health_notes), ''),
         emergency_contact = nullif(trim(p_emergency_contact), '')
   where id = p_client_id
     and user_id = auth.uid();
  if not found then
    raise exception 'Client not found' using errcode = '42501';
  end if;
end $$;

revoke all on function public.update_my_client_info(uuid, text, date, text, text, text) from public, anon;
grant execute on function public.update_my_client_info(uuid, text, date, text, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Private trainer notes about a client (existing table, trainer-only RLS)
-- -----------------------------------------------------------------------------
alter table public.client_notes
  add constraint client_notes_body_length check (length(trim(body)) between 1 and 5000);
create index if not exists client_notes_client_created_idx on public.client_notes (client_id, created_at desc);
comment on table public.client_notes is 'Private trainer notes about a client. Never visible to the client.';

-- -----------------------------------------------------------------------------
-- Private trainer note on a training session (one per session)
-- -----------------------------------------------------------------------------
create table public.session_private_notes (
  session_id  uuid primary key,
  trainer_id  uuid not null,
  body        text not null check (length(trim(body)) between 1 and 5000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  foreign key (trainer_id, session_id) references public.training_sessions (trainer_id, id) on delete cascade
);
create index session_private_notes_trainer_idx on public.session_private_notes (trainer_id);
comment on table public.session_private_notes is 'The trainer''s private note on a session. Never visible to the client; the note the client sees is training_sessions.notes.';

create trigger session_private_notes_updated_at before update on public.session_private_notes
  for each row execute function private.set_updated_at();

alter table public.session_private_notes enable row level security;

create policy session_private_notes_trainer_all on public.session_private_notes for all to authenticated
  using (trainer_id = (select private.current_trainer_id()))
  with check (trainer_id = (select private.current_trainer_id()));

-- Full update rights so the app can upsert; RLS and the composite foreign key
-- keep a note inside the trainer's own workspace.
grant select, insert, update, delete on public.session_private_notes to authenticated;
