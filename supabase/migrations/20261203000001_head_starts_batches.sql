-- Only the director starts a new batch; workers only complete the placement checks.
create or replace function public.record_placement(p jsonb) returns public.house_batch
language plpgsql security definer set search_path = public as $$
declare
  v_house uuid := (p->>'house_id')::uuid;
  v_farm uuid := public.current_farm_id();
  v_on date := (p->>'placed_on')::date;
  v_batch uuid;
  v_row public.house_batch;
  v_existing public.house_batch;
  v_seq int;
  v_name text;
begin
  if not public.can_access_house(v_house) then raise exception 'FORBIDDEN'; end if;
  if not exists (select 1 from public.house where id = v_house and active) then raise exception 'BLOCK_INACTIVE'; end if;
  select hb.* into v_existing from public.house_batch hb where hb.id = (p->>'id')::uuid;
  if v_existing.id is null then
    -- Starting a new batch (buying chicks) is the director's decision.
    if not public.is_head() then raise exception 'HEAD_ONLY'; end if;
    -- A new batch: the block must be empty (one open batch per block).
    if exists (select 1 from public.batch where house_id = v_house and status <> 'closed') then raise exception 'BLOCK_BUSY'; end if;
    select coalesce(max(seq), 0) + 1 into v_seq from public.batch b
      join public.house_batch hb on hb.batch_id = b.id
      where b.house_id = v_house and extract(year from hb.placed_on) = extract(year from v_on);
    v_name := coalesce(nullif(trim(p->>'batch_number'), ''),
                       (select code from public.house where id = v_house) || '-' || extract(year from v_on)::int || '-' || lpad(v_seq::text, 2, '0'));
    if exists (select 1 from public.batch where farm_id = v_farm and name = v_name) then raise exception 'BATCH_NUMBER_TAKEN'; end if;
    insert into public.batch (farm_id, house_id, name, seq) values (v_farm, v_house, v_name, v_seq) returning id into v_batch;
    insert into public.house_batch (id, batch_id, house_id, placed_on, hatchery, waybill_count, transport_dead, placed,
                                    parent_age_weeks, day0_weight_g, cloacal_t, crop_fill, feed_phase_since, created_by)
    values (coalesce((p->>'id')::uuid, gen_random_uuid()), v_batch, v_house, v_on, p->>'hatchery',
            (p->>'waybill_count')::int, coalesce((p->>'transport_dead')::int, 0), (p->>'placed')::int,
            (p->>'parent_age_weeks')::int, (p->>'day0_weight_g')::numeric, (p->>'cloacal_t')::numeric,
            coalesce(p->'crop_fill', '{}'::jsonb), v_on, auth.uid())
    returning * into v_row;
  else
    if v_existing.house_id <> v_house then raise exception 'FORBIDDEN'; end if;
    if now() - v_existing.created_at > interval '48 hours' and not public.is_head() then raise exception 'EDIT_WINDOW'; end if;
    insert into public.edit_history (entity, entity_id, user_id, old, new, reason)
    values ('placement', v_existing.id, auth.uid(), to_jsonb(v_existing), p, p->>'edit_reason');
    if not public.is_head() then
      -- A worker completes the placement checks (crop fill, temperature, day-0 weight); counts and date stay as the director entered them.
      update public.house_batch set crop_fill = coalesce(p->'crop_fill', crop_fill), cloacal_t = (p->>'cloacal_t')::numeric,
        day0_weight_g = (p->>'day0_weight_g')::numeric, parent_age_weeks = coalesce((p->>'parent_age_weeks')::int, parent_age_weeks),
        hatchery = coalesce(p->>'hatchery', hatchery)
      where id = v_existing.id returning * into v_row;
      return v_row;
    end if;
    update public.house_batch set placed_on = v_on, hatchery = p->>'hatchery',
      waybill_count = (p->>'waybill_count')::int, transport_dead = coalesce((p->>'transport_dead')::int, 0),
      placed = (p->>'placed')::int, parent_age_weeks = (p->>'parent_age_weeks')::int,
      day0_weight_g = (p->>'day0_weight_g')::numeric, cloacal_t = (p->>'cloacal_t')::numeric,
      crop_fill = coalesce(p->'crop_fill', crop_fill)
    where id = v_existing.id returning * into v_row;
    if nullif(trim(p->>'batch_number'), '') is not null then
      update public.batch set name = trim(p->>'batch_number') where id = v_row.batch_id and public.is_head();
    end if;
  end if;
  return v_row;
end $$;

