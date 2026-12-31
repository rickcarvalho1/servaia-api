-- Remember QuickBooks export ranges so a later overlapping export can warn.
-- Run after 20270102_raise_prices.sql.
-- Additive and idempotent. Do not run from the agent against production.

create table if not exists public.quickbooks_exports (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.service_companies(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  created_by uuid,
  created_at timestamptz not null default now()
);

create index if not exists quickbooks_exports_business_idx
  on public.quickbooks_exports (business_id, created_at desc);

alter table public.quickbooks_exports enable row level security;

drop policy if exists quickbooks_exports_owner_select on public.quickbooks_exports;
create policy quickbooks_exports_owner_select
  on public.quickbooks_exports for select to authenticated
  using (public.is_business_owner(business_id));

revoke all on public.quickbooks_exports from anon, authenticated;
grant select on public.quickbooks_exports to authenticated;
