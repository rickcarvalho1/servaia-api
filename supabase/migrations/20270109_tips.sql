-- Tips on card receipts, standing tips, and tip tokens.
-- Run after 20270108_refunds_and_job_claim.sql.
-- Additive and idempotent. Do not run from the agent against production.

alter table public.service_companies
  add column if not exists tips_enabled boolean not null default true,
  add column if not exists tip_percents integer[] not null default '{15,20,25}';

alter table public.customers
  add column if not exists standing_tip_percent numeric,
  add column if not exists standing_tip_cents integer;

alter table public.payments
  add column if not exists pending_tip_cents integer not null default 0,
  add column if not exists tip_amount numeric not null default 0,
  add column if not exists tip_crew_member text;

create table if not exists public.job_tips (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.service_companies(id) on delete cascade,
  payment_id uuid not null references public.payments(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  amount_cents integer not null check (amount_cents > 0),
  crew_member text,
  stripe_payment_intent_id text,
  status text not null default 'charged' check (status in ('charged', 'failed')),
  created_at timestamptz not null default now(),
  unique (payment_id)
);

create table if not exists public.tip_tokens (
  token text primary key,
  business_id uuid not null references public.service_companies(id) on delete cascade,
  payment_id uuid not null references public.payments(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.job_tips enable row level security;
alter table public.tip_tokens enable row level security;

drop policy if exists job_tips_member_select on public.job_tips;
create policy job_tips_member_select
  on public.job_tips for select to authenticated
  using (public.is_business_member(business_id));

revoke all on public.job_tips, public.tip_tokens from anon, authenticated;
grant select on public.job_tips to authenticated;
