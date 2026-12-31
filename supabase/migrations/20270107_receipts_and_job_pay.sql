-- Job pay links, receipt delivery, and owner payment notices.
-- Run after 20270106_invite_phone_email.sql.
-- Additive and idempotent. Do not run from the agent against production.

alter table public.customers
  add column if not exists sms_opt_in boolean not null default false;

alter table public.service_companies
  add column if not exists payment_notice text not null default 'daily';

create table if not exists public.job_pay_tokens (
  token text primary key,
  business_id uuid not null references public.service_companies(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  job_id uuid not null references public.payments(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists job_pay_tokens_open_job_uidx
  on public.job_pay_tokens (job_id)
  where used_at is null;

create table if not exists public.receipt_deliveries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.service_companies(id) on delete cascade,
  payment_id uuid,
  kind text not null,
  channel text not null check (channel in ('sms', 'email')),
  status text not null check (status in ('sent', 'failed', 'skipped')),
  error text,
  created_at timestamptz not null default now(),
  unique (payment_id, kind, channel)
);

create table if not exists public.owner_activity (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.service_companies(id) on delete cascade,
  payment_id uuid,
  kind text not null,
  label text not null,
  amount numeric,
  created_at timestamptz not null default now()
);

create table if not exists public.owner_notice_log (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.service_companies(id) on delete cascade,
  kind text not null,
  notice_key text not null,
  created_at timestamptz not null default now(),
  unique (business_id, kind, notice_key)
);

alter table public.job_pay_tokens enable row level security;
alter table public.receipt_deliveries enable row level security;
alter table public.owner_activity enable row level security;
alter table public.owner_notice_log enable row level security;

drop policy if exists receipt_deliveries_member_select on public.receipt_deliveries;
create policy receipt_deliveries_member_select
  on public.receipt_deliveries for select to authenticated
  using (public.is_business_member(business_id));

drop policy if exists owner_activity_member_select on public.owner_activity;
create policy owner_activity_member_select
  on public.owner_activity for select to authenticated
  using (public.is_business_member(business_id));

revoke all on public.job_pay_tokens, public.receipt_deliveries, public.owner_activity, public.owner_notice_log from anon, authenticated;
grant select on public.receipt_deliveries, public.owner_activity to authenticated;
