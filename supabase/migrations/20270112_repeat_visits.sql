-- Repeat visit series, day-before reminders, on-the-way messages, and SMS usage.
-- Run after 20270111_referrals.sql.
-- Additive and idempotent. Do not run from the agent against production.
--
-- payments.scheduled_for: this repo never declared the original column type.
-- If it is timestamp without time zone, convert stored wall times with the
-- business time zone so later reads are timestamptz.

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'payments'
      and column_name = 'scheduled_for'
      and data_type = 'timestamp without time zone'
  ) then
    alter table public.payments
      alter column scheduled_for type timestamptz
      using scheduled_for at time zone coalesce(
        (select timezone from public.service_companies where id = business_id),
        'America/New_York'
      );
  end if;
end $$;

alter table public.service_companies
  add column if not exists day_before_reminders boolean not null default true,
  add column if not exists sms_reminders_enabled boolean not null default false,
  add column if not exists on_the_way_enabled boolean not null default true;

alter table public.payments
  add column if not exists series_id uuid,
  add column if not exists occurrence_date date,
  add column if not exists skipped_at timestamptz;

create table if not exists public.visit_series (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.service_companies(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  quote_id uuid,
  frequency text not null check (frequency in ('weekly', 'biweekly', 'four_weeks', 'monthly', 'custom')),
  custom_interval_days integer,
  start_date date not null,
  end_date date,
  time_local text not null default '08:00',
  assigned_to text,
  fixed_price numeric,
  services jsonb not null default '[]'::jsonb,
  status text not null default 'active' check (status in ('active', 'paused', 'stopped')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists payments_series_occurrence_uidx
  on public.payments (series_id, occurrence_date)
  where series_id is not null and occurrence_date is not null;

create index if not exists payments_business_scheduled_idx
  on public.payments (business_id, job_status, scheduled_for);

create index if not exists visit_series_business_status_idx
  on public.visit_series (business_id, status);

create table if not exists public.visit_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.service_companies(id) on delete cascade,
  payment_id uuid not null references public.payments(id) on delete cascade,
  kind text not null check (kind in ('reminder', 'on_the_way')),
  channel text not null check (channel in ('sms', 'email', 'none')),
  body text not null,
  created_at timestamptz not null default now(),
  unique (payment_id, kind)
);

create table if not exists public.sms_usage_monthly (
  business_id uuid not null references public.service_companies(id) on delete cascade,
  month text not null,
  sms_count integer not null default 0,
  email_fallback_count integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (business_id, month)
);

alter table public.visit_series enable row level security;
alter table public.visit_messages enable row level security;
alter table public.sms_usage_monthly enable row level security;

drop policy if exists visit_series_member_select on public.visit_series;
create policy visit_series_member_select
  on public.visit_series for select to authenticated
  using (public.is_business_member(business_id));

drop policy if exists visit_messages_member_select on public.visit_messages;
create policy visit_messages_member_select
  on public.visit_messages for select to authenticated
  using (public.is_business_member(business_id));

drop policy if exists sms_usage_member_select on public.sms_usage_monthly;
create policy sms_usage_member_select
  on public.sms_usage_monthly for select to authenticated
  using (public.is_business_member(business_id));

revoke all on public.visit_series, public.visit_messages, public.sms_usage_monthly from anon, authenticated;
grant select on public.visit_series, public.visit_messages, public.sms_usage_monthly to authenticated;
