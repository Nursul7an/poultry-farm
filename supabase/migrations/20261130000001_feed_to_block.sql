-- Feed can be issued to a BLOCK, also before its batch starts (bins are filled before the chicks arrive).
-- An issue to an empty block waits there and is attached to the next batch started in that block.

alter table public.feed_issue add column house_id uuid references public.house (id);
update public.feed_issue i set house_id = hb.house_id from public.house_batch hb where hb.id = i.house_batch_id;
alter table public.feed_issue alter column house_id set not null;
alter table public.feed_issue alter column house_batch_id drop not null;
create index feed_issue_house on public.feed_issue (house_id);

-- Access by block (a worker: own blocks; the director: all).
drop policy feed_issue_read on public.feed_issue;
drop policy feed_issue_insert on public.feed_issue;
drop policy feed_issue_update on public.feed_issue;
drop policy feed_issue_head_delete on public.feed_issue;
create policy feed_issue_read on public.feed_issue for select using (public.can_access_house(house_id));
create policy feed_issue_insert on public.feed_issue for insert with check (public.can_access_house(house_id));
create policy feed_issue_update on public.feed_issue for update using (public.can_access_house(house_id));
create policy feed_issue_head_delete on public.feed_issue for delete using (public.is_head() and public.can_access_house(house_id));

-- Stock and consistency: the lot is on this block's farm; a batch, if given, is this block's; enough left.
create or replace function public.feed_issue_stock() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_left numeric; v_lot public.feed_lot;
begin
  select * into v_lot from public.feed_lot where id = new.lot_id for update;
  if v_lot.farm_id is distinct from (select farm_id from public.house where id = new.house_id) then raise exception 'FORBIDDEN'; end if;
  if new.house_batch_id is not null and not exists (select 1 from public.house_batch where id = new.house_batch_id and house_id = new.house_id) then
    raise exception 'FORBIDDEN';
  end if;
  select v_lot.kg - coalesce(sum(kg), 0) into v_left from public.feed_issue where lot_id = new.lot_id and id <> new.id;
  if new.kg > v_left then raise exception 'LOT_EMPTY'; end if;
  return new;
end $$;

-- The 48 h / closed-batch rule skips the automatic attach below (it is not a person editing the record).
create or replace function public.operation_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_status text;
begin
  if current_setting('app.attaching_issues', true) = 'on' then return new; end if;
  select b.status into v_status from public.house_batch hb join public.batch b on b.id = hb.batch_id where hb.id = new.house_batch_id;
  if v_status = 'closed' then raise exception 'BATCH_CLOSED'; end if;
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
  else
    if new.house_batch_id is distinct from old.house_batch_id and old.house_batch_id is not null
       or new.created_by is distinct from old.created_by or new.created_at <> old.created_at then
      raise exception 'IMMUTABLE_FIELDS';
    end if;
    if now() - old.created_at > interval '48 hours' then
      if not public.is_head() then raise exception 'EDIT_WINDOW'; end if;
      if coalesce(trim(new.edit_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

-- When a batch starts in a block, feed already issued to that block belongs to it.
create or replace function public.attach_block_feed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.attaching_issues', 'on', true);
  update public.feed_issue set house_batch_id = new.id where house_id = new.house_id and house_batch_id is null;
  perform set_config('app.attaching_issues', 'off', true);
  return new;
end $$;
create trigger attach_block_feed after insert on public.house_batch for each row execute function public.attach_block_feed();
