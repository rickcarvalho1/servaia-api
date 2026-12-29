-- Servaia Pro schema. Review before running. Do not run this from the agent
-- against production.
--
-- Run order after Rick approves:
-- 1. PR #1 20261228_tighten_rls.sql
-- 2. PR #1 supplemental SQL for views, grants, default privileges, and
--    service_companies column grants (when that lands on the PR #1 branch)
-- 3. PR #1 20261229_disable_card_surcharge.sql
-- 4. This file, 20261229_servaia_pro.sql
--
-- This migration requires public.is_business_member(uuid) from PR #1.

alter table public.service_companies
  add column if not exists plan text not null default 'free',
  add column if not exists stripe_subscription_id text,
  add column if not exists pro_current_period_end timestamptz,
  add column if not exists google_review_url text,
  add column if not exists review_requests_enabled boolean not null default false;

alter table public.customers
  add column if not exists payment_method_type text not null default 'card',
  add column if not exists bank_last4 text,
  add column if not exists bank_name text,
  add column if not exists payment_method_status text;

alter table public.payments
  add column if not exists payment_method_type text,
  add column if not exists review_request_sent_at timestamptz,
  add column if not exists source text,
  add column if not exists source_id uuid;

create table if not exists public.recurring_plans (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.service_companies(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  description text,
  amount_cents integer not null check (amount_cents > 0),
  frequency text not null check (frequency in ('weekly', 'biweekly', 'monthly', 'custom')),
  custom_interval_days integer,
  start_date date not null,
  end_date date,
  next_charge_date date not null,
  status text not null default 'active' check (status in ('active', 'paused', 'cancelled', 'completed')),
  last_charged_at timestamptz,
  last_payment_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists recurring_plans_due_idx
  on public.recurring_plans (status, next_charge_date);
create index if not exists recurring_plans_business_idx
  on public.recurring_plans (business_id, status);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.service_companies(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  status text not null default 'draft' check (status in ('draft', 'processing', 'charged', 'failed', 'cancelled')),
  total_cents integer not null default 0,
  stripe_charge_id text,
  payment_id uuid,
  notes text,
  charged_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.invoice_line_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  description text not null,
  quantity numeric not null default 1 check (quantity > 0),
  unit_price_cents integer not null check (unit_price_cents >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.payment_retries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.service_companies(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  payment_id uuid,
  source text not null,
  source_id uuid,
  amount_cents integer not null,
  description text,
  attempt_count integer not null default 0,
  next_retry_at timestamptz,
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'exhausted', 'cancelled')),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists payment_retries_due_idx
  on public.payment_retries (status, next_retry_at);

-- Free plan: 10 customers. Existing businesses over the cap keep current rows
-- but cannot insert more until they upgrade to Pro.
create or replace function public.enforce_free_customer_cap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  company record;
  customer_count integer;
begin
  select plan, subscription_status, pro_current_period_end
    into company
  from public.service_companies
  where id = new.business_id;

  if company.plan = 'pro' and (
    lower(coalesce(company.subscription_status, '')) in ('active', 'trialing', 'past_due')
    or (
      company.pro_current_period_end is not null
      and company.pro_current_period_end > now()
    )
  ) then
    return new;
  end if;

  select count(*) into customer_count
  from public.customers
  where business_id = new.business_id;

  if customer_count >= 10 then
    raise exception 'FREE_CUSTOMER_CAP'
      using errcode = 'P0001',
            hint = 'Upgrade to Servaia Pro to add more than 10 customers.';
  end if;

  return new;
end;
$$;

drop trigger if exists customers_free_cap on public.customers;
create trigger customers_free_cap
  before insert on public.customers
  for each row
  execute function public.enforce_free_customer_cap();

-- Recurring plans, invoices, and retries may only reference a customer
-- that belongs to the same business. The billing jobs also check this.
create or replace function public.enforce_customer_same_business()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  customer_business uuid;
begin
  select business_id into customer_business
  from public.customers
  where id = new.customer_id;

  if customer_business is null or customer_business <> new.business_id then
    raise exception 'CUSTOMER_BUSINESS_MISMATCH'
      using errcode = 'P0001',
            hint = 'The customer must belong to the same business.';
  end if;

  return new;
end;
$$;

drop trigger if exists recurring_plans_same_business on public.recurring_plans;
create trigger recurring_plans_same_business
  before insert or update of business_id, customer_id on public.recurring_plans
  for each row
  execute function public.enforce_customer_same_business();

drop trigger if exists invoices_same_business on public.invoices;
create trigger invoices_same_business
  before insert or update of business_id, customer_id on public.invoices
  for each row
  execute function public.enforce_customer_same_business();

drop trigger if exists payment_retries_same_business on public.payment_retries;
create trigger payment_retries_same_business
  before insert or update of business_id, customer_id on public.payment_retries
  for each row
  execute function public.enforce_customer_same_business();

-- Only the Stripe webhook / service role may change Pro billing fields.
create or replace function public.protect_pro_billing_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') then
    if new.plan is distinct from old.plan
      or new.subscription_status is distinct from old.subscription_status
      or new.stripe_subscription_id is distinct from old.stripe_subscription_id
      or new.pro_current_period_end is distinct from old.pro_current_period_end
      or new.stripe_customer_id is distinct from old.stripe_customer_id
    then
      raise exception 'PRO_BILLING_LOCKED'
        using errcode = 'P0001',
              hint = 'Plan and subscription status can only be changed by the Stripe webhook.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists service_companies_protect_pro_billing on public.service_companies;
create trigger service_companies_protect_pro_billing
  before update on public.service_companies
  for each row
  execute function public.protect_pro_billing_columns();

alter table public.recurring_plans enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_line_items enable row level security;
alter table public.payment_retries enable row level security;

-- Future tables inherit broad default grants unless those defaults change.
-- Keep client access read-only and per business. Writes go through the service role.
grant all on public.recurring_plans, public.invoices,
  public.invoice_line_items, public.payment_retries to service_role;

revoke all on public.recurring_plans, public.invoices,
  public.invoice_line_items, public.payment_retries from anon, authenticated;

grant select on public.recurring_plans, public.invoices,
  public.invoice_line_items, public.payment_retries to authenticated;

drop policy if exists recurring_plans_member_all on public.recurring_plans;
drop policy if exists recurring_plans_member_select on public.recurring_plans;
create policy recurring_plans_member_select
  on public.recurring_plans for select to authenticated
  using (
    public.is_business_member(business_id)
    and exists (
      select 1 from public.customers c
      where c.id = customer_id and c.business_id = recurring_plans.business_id
    )
  );

drop policy if exists invoices_member_all on public.invoices;
drop policy if exists invoices_member_select on public.invoices;
create policy invoices_member_select
  on public.invoices for select to authenticated
  using (
    public.is_business_member(business_id)
    and exists (
      select 1 from public.customers c
      where c.id = customer_id and c.business_id = invoices.business_id
    )
  );

drop policy if exists invoice_line_items_member_all on public.invoice_line_items;
drop policy if exists invoice_line_items_member_select on public.invoice_line_items;
create policy invoice_line_items_member_select
  on public.invoice_line_items for select to authenticated
  using (
    exists (
      select 1 from public.invoices i
      where i.id = invoice_id and public.is_business_member(i.business_id)
    )
  );

drop policy if exists payment_retries_member_select on public.payment_retries;
create policy payment_retries_member_select
  on public.payment_retries for select to authenticated
  using (
    public.is_business_member(business_id)
    and exists (
      select 1 from public.customers c
      where c.id = customer_id and c.business_id = payment_retries.business_id
    )
  );

revoke all on function public.enforce_free_customer_cap() from public, anon, authenticated;
revoke all on function public.enforce_customer_same_business() from public, anon, authenticated;
revoke all on function public.protect_pro_billing_columns() from public, anon, authenticated;

-- Members can still edit branding and payment-setup fields from the current UI.
-- They cannot update plan, subscription_status, or other Pro billing columns.
revoke update on public.service_companies from authenticated;
grant update (
  logo_url,
  company_name,
  role_name_owner,
  role_name_manager,
  role_name_tech,
  tax_enabled,
  tax_percentage,
  onboarding_dismissed,
  surcharge_enabled,
  surcharge_percentage
) on public.service_companies to authenticated;
