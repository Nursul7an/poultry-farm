-- The director can return a closed batch to work (e.g. it was closed before its sale was recorded),
-- as long as its block has not started another batch. The stored result is cleared; it is recomputed on closing.
create or replace function public.reopen_batch(p_batch uuid) returns public.batch
language plpgsql security definer set search_path = public as $$
declare v_row public.batch;
begin
  if not public.is_head() then raise exception 'FORBIDDEN'; end if;
  select * into v_row from public.batch where id = p_batch and farm_id = public.current_farm_id();
  if v_row.id is null then raise exception 'FORBIDDEN'; end if;
  if v_row.status <> 'closed' then return v_row; end if;
  if exists (select 1 from public.batch where house_id = v_row.house_id and status <> 'closed' and id <> v_row.id) then raise exception 'BLOCK_BUSY'; end if;
  update public.batch set status = 'open', closed_at = null, result = null where id = p_batch returning * into v_row;
  return v_row;
end $$;
grant execute on function public.reopen_batch(uuid) to authenticated;
