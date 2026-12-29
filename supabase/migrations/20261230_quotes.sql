-- Servaia quotes with customer approval.
-- Review before running. Do not run this from the agent against production.
--
-- Run order after Rick approves:
-- 1. Deploy PR #1 code, then apply 20261228_tighten_rls.sql as one script.
-- 2. 20261229_disable_card_surcharge.sql is optional after step 1.
-- 3. Apply PR #2 20261229_servaia_pro.sql.
-- 4. This file, 20261230_quotes.sql.
--
-- This migration requires public.is_business_member(uuid) from PR #1
-- and public.enforce_customer_same_business() from PR #2.
-- Do not repeat the broad default-privilege grants from earlier migrations.

alter table public.payments
  add column if not exists quote_id uuid;

create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.service_companies(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  status text not null default 'draft'
    check (status in ('draft', 'sent', 'approved', 'declined', 'expired')),
  token text unique,
  token_expires_at timestamptz,
  notes text,
  total_cents integer not null default 0 check (total_cents >= 0),
  deposit_cents integer not null default 0 check (deposit_cents >= 0),
  deposit_status text not null default 'none'
    check (deposit_status in ('none', 'pending', 'paid', 'failed', 'refunded')),
  deposit_payment_intent_id text,
  deposit_paid_at timestamptz,
  deposit_refund_id text,
  setup_intent_id text,
  job_id uuid unique,
  approved_at timestamptz,
  declined_at timestamptz,
  sent_at timestamptz,
  consent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint quotes_deposit_not_over_total check (deposit_cents <= total_cents)
);

create table if not exists public.quote_line_items (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes(id) on delete cascade,
  description text not null,
  quantity numeric not null default 1 check (quantity > 0),
  unit_price_cents integer not null check (unit_price_cents >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists quotes_business_idx
  on public.quotes (business_id, created_at desc);
create index if not exists quotes_customer_idx
  on public.quotes (customer_id);
create index if not exists quotes_token_idx
  on public.quotes (token)
  where token is not null;
create unique index if not exists quotes_deposit_pi_uidx
  on public.quotes (deposit_payment_intent_id)
  where deposit_payment_intent_id is not null;
create unique index if not exists payments_quote_id_uidx
  on public.payments (quote_id)
  where quote_id is not null;
create index if not exists quote_line_items_quote_idx
  on public.quote_line_items (quote_id, sort_order);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'payments_quote_id_fkey'
  ) then
    alter table public.payments
      add constraint payments_quote_id_fkey
      foreign key (quote_id) references public.quotes(id) on delete set null;
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'quotes_job_id_fkey'
  ) then
    alter table public.quotes
      add constraint quotes_job_id_fkey
      foreign key (job_id) references public.payments(id) on delete set null;
  end if;
end $$;

drop trigger if exists quotes_same_business on public.quotes;
create trigger quotes_same_business
  before insert or update of business_id, customer_id on public.quotes
  for each row
  execute function public.enforce_customer_same_business();

create or replace function public.lock_non_draft_quotes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'QUOTE_LOCKED'
        using errcode = 'P0001',
              hint = 'Only draft quotes can be deleted.';
    end if;
    return old;
  end if;

  if old.status <> 'draft' then
    if new.business_id is distinct from old.business_id
      or new.customer_id is distinct from old.customer_id
      or new.total_cents is distinct from old.total_cents
      or new.deposit_cents is distinct from old.deposit_cents
      or new.notes is distinct from old.notes
    then
      raise exception 'QUOTE_LOCKED'
        using errcode = 'P0001',
              hint = 'Sent, approved, declined, and expired quotes cannot change amounts or line items.';
    end if;
  end if;

  if old.status = 'approved' and new.status is distinct from 'approved' then
    raise exception 'QUOTE_LOCKED'
      using errcode = 'P0001',
            hint = 'Approved quotes stay approved.';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists quotes_lock_non_draft on public.quotes;
create trigger quotes_lock_non_draft
  before update or delete on public.quotes
  for each row
  execute function public.lock_non_draft_quotes();

create or replace function public.lock_quote_line_items()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  quote_status text;
  target_quote uuid;
begin
  target_quote := coalesce(new.quote_id, old.quote_id);
  select status into quote_status from public.quotes where id = target_quote;
  if quote_status is not null and quote_status <> 'draft' then
    raise exception 'QUOTE_LOCKED'
      using errcode = 'P0001',
            hint = 'Line items can only change while the quote is a draft.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists quote_line_items_locked on public.quote_line_items;
create trigger quote_line_items_locked
  before insert or update or delete on public.quote_line_items
  for each row
  execute function public.lock_quote_line_items();

alter table public.quotes enable row level security;
alter table public.quote_line_items enable row level security;

grant all on public.quotes, public.quote_line_items to service_role;

revoke all on public.quotes, public.quote_line_items from anon, authenticated;

grant select on public.quotes, public.quote_line_items to authenticated;

drop policy if exists quotes_member_select on public.quotes;
create policy quotes_member_select
  on public.quotes for select to authenticated
  using (
    public.is_business_member(business_id)
    and exists (
      select 1 from public.customers c
      where c.id = customer_id and c.business_id = quotes.business_id
    )
  );

drop policy if exists quote_line_items_member_select on public.quote_line_items;
create policy quote_line_items_member_select
  on public.quote_line_items for select to authenticated
  using (
    exists (
      select 1 from public.quotes q
      where q.id = quote_id and public.is_business_member(q.business_id)
    )
  );

revoke all on function public.lock_non_draft_quotes() from public, anon, authenticated;
revoke all on function public.lock_quote_line_items() from public, anon, authenticated;
