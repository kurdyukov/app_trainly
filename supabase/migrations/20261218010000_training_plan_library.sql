-- =============================================================================
-- Trainly: training plan library
--
-- A library plan is a training plan that belongs to no client
-- (training_plans.client_id is empty). The trainer builds it under
-- Settings > Training plans, with as many workouts as they like, and assigns
-- it to clients. Assigning gives the client their own copy, which the trainer
-- can then adjust for that client; the library plan stays as it is.
--
-- copy_training_plan(plan, client) now also works the other way round:
--   * library plan  -> client: the client's new active plan (the current one
--                      is finished today), as before
--   * any plan      -> no client (p_client_id null): a new library plan, e.g.
--                      to keep a client's plan for reuse
--
-- Clients never see library plans: their read rule only matches their own
-- client_id.
-- =============================================================================

alter table public.training_plans alter column client_id drop not null;
comment on table public.training_plans is 'A training plan. With a client: that client''s plan (one active per client, finished ones stay as history; the client reads it). Without a client: a plan in the trainer''s library, to assign to clients.';
create index training_plans_library_idx on public.training_plans (trainer_id, name) where client_id is null;

-- Library plans have no start or end of their own.
create or replace function public.copy_training_plan(p_plan_id uuid, p_client_id uuid)
returns uuid
language plpgsql set search_path = '' as $$
declare
  v_trainer uuid := private.current_trainer_id();
  v_src public.training_plans;
  v_id uuid;
  v_w uuid;
  w record;
begin
  select * into v_src from public.training_plans where id = p_plan_id and trainer_id = v_trainer;
  if not found then
    raise exception 'Plan not found' using errcode = '42501';
  end if;

  if p_client_id is not null then
    if not exists (select 1 from public.clients where id = p_client_id and trainer_id = v_trainer) then
      raise exception 'Client not found' using errcode = '42501';
    end if;
    update public.training_plans set is_active = false, ended_on = current_date
     where client_id = p_client_id and is_active;
  end if;

  insert into public.training_plans (trainer_id, client_id, name, goal)
  values (v_trainer, p_client_id, v_src.name, v_src.goal)
  returning id into v_id;

  for w in select * from public.plan_workouts where plan_id = v_src.id order by position, created_at loop
    insert into public.plan_workouts (trainer_id, plan_id, position, name)
    values (v_trainer, v_id, w.position, w.name)
    returning id into v_w;
    insert into public.plan_exercises (trainer_id, workout_id, exercise_id, position,
                                       target_sets, target_reps, target_weight, target_seconds, note)
    select v_trainer, v_w, exercise_id, position, target_sets, target_reps, target_weight, target_seconds, note
      from public.plan_exercises where workout_id = w.id;
  end loop;
  return v_id;
end $$;

-- A workout of a library plan cannot be logged in a session (only a client's
-- own plan can); start_session_workout already checks the plan's client.
