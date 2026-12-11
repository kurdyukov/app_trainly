-- =============================================================================
-- Trainly: client body basics and target weight
--
-- Adds to the shared client information (seen and edited by the trainer and
-- the client, like goals and health notes):
--   start_weight_kg   weight when the client started, in kg
--   height_cm         height, in cm
--   target_weight_kg  the weight the client is aiming for, in kg
--
-- The app shows a small stats row from these: sessions done, BMI (start
-- weight / height^2) and start weight. Nothing is stored for the stats.
--
-- update_my_client_info() gets the three new parameters, so the client can
-- fill them in from their profile.
-- =============================================================================

alter table public.clients
  add column start_weight_kg  numeric(5,1) check (start_weight_kg between 20 and 400),
  add column height_cm        numeric(4,1) check (height_cm between 50 and 250),
  add column target_weight_kg numeric(5,1) check (target_weight_kg between 20 and 400);
comment on column public.clients.start_weight_kg  is 'Weight when the client started, kg. Shared with the client.';
comment on column public.clients.height_cm        is 'Height, cm. Shared with the client.';
comment on column public.clients.target_weight_kg is 'Target weight, kg. Shared with the client.';

grant insert (start_weight_kg, height_cm, target_weight_kg) on public.clients to authenticated;
grant update (start_weight_kg, height_cm, target_weight_kg) on public.clients to authenticated;

-- Replace the client's own update function with one that also takes the new
-- fields. The old signature is dropped so there is only one way in.
drop function public.update_my_client_info(uuid, text, date, text, text, text);

create function public.update_my_client_info(
  p_client_id         uuid,
  p_phone             text,
  p_birth_date        date,
  p_goals             text,
  p_health_notes      text,
  p_emergency_contact text,
  p_start_weight_kg   numeric default null,
  p_height_cm         numeric default null,
  p_target_weight_kg  numeric default null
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
         emergency_contact = nullif(trim(p_emergency_contact), ''),
         start_weight_kg   = p_start_weight_kg,
         height_cm         = p_height_cm,
         target_weight_kg  = p_target_weight_kg
   where id = p_client_id
     and user_id = auth.uid();
  if not found then
    raise exception 'Client not found' using errcode = '42501';
  end if;
end $$;

revoke all on function public.update_my_client_info(uuid, text, date, text, text, text, numeric, numeric, numeric) from public, anon;
grant execute on function public.update_my_client_info(uuid, text, date, text, text, text, numeric, numeric, numeric) to authenticated;
