-- Raise prices with history, idempotency, and one undo.
-- Run after 20270101_customer_pricing.sql.
-- Additive and idempotent. Do not run from the agent against production.

create table if not exists public.price_change_batches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.service_companies(id) on delete cascade,
  request_id text not null,
  kind text not null check (kind in ('percent', 'dollars')),
  value numeric not null,
  rounding text not null check (rounding in ('exact', 'nearest_dollar', 'nearest_five')),
  scope text not null check (scope in ('defaults', 'customers', 'both')),
  include_recurring boolean not null default false,
  status text not null default 'applied' check (status in ('applied', 'undone')),
  created_by uuid,
  created_at timestamptz not null default now(),
  undone_at timestamptz,
  unique (business_id, request_id)
);

create table if not exists public.price_change_items (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.price_change_batches(id) on delete cascade,
  business_id uuid not null references public.service_companies(id) on delete cascade,
  target_kind text not null check (target_kind in ('default', 'customer', 'recurring')),
  service_id uuid,
  customer_id uuid,
  recurring_plan_id uuid,
  old_price numeric not null,
  new_price numeric not null,
  skipped_undo boolean not null default false
);

create index if not exists price_change_batches_business_idx
  on public.price_change_batches (business_id, created_at desc);

alter table public.price_change_batches enable row level security;
alter table public.price_change_items enable row level security;

drop policy if exists price_change_batches_owner_select on public.price_change_batches;
create policy price_change_batches_owner_select
  on public.price_change_batches for select to authenticated
  using (public.is_business_owner(business_id));

drop policy if exists price_change_items_owner_select on public.price_change_items;
create policy price_change_items_owner_select
  on public.price_change_items for select to authenticated
  using (public.is_business_owner(business_id));

revoke all on public.price_change_batches, public.price_change_items from anon, authenticated;
grant select on public.price_change_batches, public.price_change_items to authenticated;

create or replace function public.round_raised_price(amount numeric, rounding text)
returns numeric
language plpgsql
immutable
set search_path = public
as $$
begin
  if amount < 0 then
    amount := 0;
  end if;
  if rounding = 'nearest_dollar' then
    return greatest(0, round(amount, 0));
  end if;
  if rounding = 'nearest_five' then
    return greatest(0, round(amount / 5) * 5);
  end if;
  return greatest(0, round(amount, 2));
end;
$$;

create or replace function public.apply_price_raise(
  p_business_id uuid,
  p_request_id text,
  p_kind text,
  p_value numeric,
  p_rounding text,
  p_scope text,
  p_service_ids uuid[],
  p_include_recurring boolean,
  p_created_by uuid
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  existing uuid;
  batch_id uuid;
  rec record;
  old_price numeric;
  new_price numeric;
begin
  if not public.is_business_owner(p_business_id) then
    raise exception 'Only the owner can raise prices';
  end if;

  select id into existing
  from public.price_change_batches
  where business_id = p_business_id and request_id = p_request_id;

  if existing is not null then
    return existing;
  end if;

  insert into public.price_change_batches (
    business_id, request_id, kind, value, rounding, scope, include_recurring, created_by
  ) values (
    p_business_id, p_request_id, p_kind, p_value, p_rounding, p_scope, coalesce(p_include_recurring, false), p_created_by
  ) returning id into batch_id;

  if p_scope in ('defaults', 'both') then
    for rec in
      select id, name, default_price
      from public.services
      where business_id = p_business_id
        and (p_service_ids is null or id = any(p_service_ids))
    loop
      old_price := coalesce(rec.default_price, 0);
      if p_kind = 'percent' then
        new_price := public.round_raised_price(old_price * (1 + p_value / 100), p_rounding);
      else
        new_price := public.round_raised_price(old_price + p_value, p_rounding);
      end if;
      update public.services set default_price = new_price where id = rec.id and business_id = p_business_id;
      insert into public.price_change_items (
        batch_id, business_id, target_kind, service_id, old_price, new_price
      ) values (batch_id, p_business_id, 'default', rec.id, old_price, new_price);
    end loop;
  end if;

  if p_scope in ('customers', 'both') then
    for rec in
      select cs.customer_id, cs.service_id, cs.price
      from public.customer_services cs
      join public.customers c on c.id = cs.customer_id
      join public.services s on s.id = cs.service_id
      where c.business_id = p_business_id
        and s.business_id = p_business_id
        and (p_service_ids is null or cs.service_id = any(p_service_ids))
    loop
      old_price := coalesce(rec.price, 0);
      if p_kind = 'percent' then
        new_price := public.round_raised_price(old_price * (1 + p_value / 100), p_rounding);
      else
        new_price := public.round_raised_price(old_price + p_value, p_rounding);
      end if;
      update public.customer_services
        set price = new_price, updated_at = now()
        where customer_id = rec.customer_id and service_id = rec.service_id;
      insert into public.price_change_items (
        batch_id, business_id, target_kind, service_id, customer_id, old_price, new_price
      ) values (batch_id, p_business_id, 'customer', rec.service_id, rec.customer_id, old_price, new_price);
    end loop;
  end if;

  if coalesce(p_include_recurring, false) then
    for rec in
      select id, amount_cents
      from public.recurring_plans
      where business_id = p_business_id and status = 'active'
    loop
      old_price := coalesce(rec.amount_cents, 0) / 100.0;
      if p_kind = 'percent' then
        new_price := public.round_raised_price(old_price * (1 + p_value / 100), p_rounding);
      else
        new_price := public.round_raised_price(old_price + p_value, p_rounding);
      end if;
      update public.recurring_plans
        set amount_cents = round(new_price * 100), updated_at = now()
        where id = rec.id and business_id = p_business_id;
      insert into public.price_change_items (
        batch_id, business_id, target_kind, recurring_plan_id, old_price, new_price
      ) values (batch_id, p_business_id, 'recurring', rec.id, old_price, new_price);
    end loop;
  end if;

  return batch_id;
end;
$$;

create or replace function public.undo_price_raise(p_business_id uuid, p_batch_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  rec record;
  restored integer := 0;
  current_price numeric;
begin
  if not public.is_business_owner(p_business_id) then
    raise exception 'Only the owner can undo a price raise';
  end if;

  if not exists (
    select 1 from public.price_change_batches
    where id = p_batch_id and business_id = p_business_id and status = 'applied'
  ) then
    raise exception 'That price change cannot be undone';
  end if;

  for rec in
    select * from public.price_change_items
    where batch_id = p_batch_id and business_id = p_business_id
  loop
    if rec.target_kind = 'default' then
      select default_price into current_price from public.services where id = rec.service_id;
      if current_price = rec.new_price then
        update public.services set default_price = rec.old_price where id = rec.service_id;
        restored := restored + 1;
      else
        update public.price_change_items set skipped_undo = true where id = rec.id;
      end if;
    elsif rec.target_kind = 'customer' then
      select price into current_price
      from public.customer_services
      where customer_id = rec.customer_id and service_id = rec.service_id;
      if current_price = rec.new_price then
        update public.customer_services
          set price = rec.old_price, updated_at = now()
          where customer_id = rec.customer_id and service_id = rec.service_id;
        restored := restored + 1;
      else
        update public.price_change_items set skipped_undo = true where id = rec.id;
      end if;
    elsif rec.target_kind = 'recurring' then
      select amount_cents / 100.0 into current_price from public.recurring_plans where id = rec.recurring_plan_id;
      if current_price = rec.new_price then
        update public.recurring_plans
          set amount_cents = round(rec.old_price * 100), updated_at = now()
          where id = rec.recurring_plan_id;
        restored := restored + 1;
      else
        update public.price_change_items set skipped_undo = true where id = rec.id;
      end if;
    end if;
  end loop;

  update public.price_change_batches
    set status = 'undone', undone_at = now()
    where id = p_batch_id;

  return restored;
end;
$$;

revoke all on function public.round_raised_price(numeric, text) from public, anon;
revoke all on function public.apply_price_raise(uuid, text, text, numeric, text, text, uuid[], boolean, uuid) from public, anon;
revoke all on function public.undo_price_raise(uuid, uuid) from public, anon;
grant execute on function public.apply_price_raise(uuid, text, text, numeric, text, text, uuid[], boolean, uuid) to authenticated;
grant execute on function public.undo_price_raise(uuid, uuid) to authenticated;
