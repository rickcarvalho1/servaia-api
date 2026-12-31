-- Automatic referral codes and Pro rewards.
-- Run after 20270110_cancellation_fee.sql.
-- Additive and idempotent. Do not run from the agent against production.

alter table public.service_companies
  add column if not exists referral_code text,
  add column if not exists referred_by_code text,
  add column if not exists referral_trial boolean not null default false,
  add column if not exists payout_bank_last4 text;

create unique index if not exists service_companies_referral_code_uidx
  on public.service_companies (referral_code)
  where referral_code is not null;

create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_business_id uuid not null references public.service_companies(id) on delete cascade,
  referred_business_id uuid not null references public.service_companies(id) on delete cascade,
  code text not null,
  status text not null default 'pending' check (status in ('pending', 'rewarded', 'blocked')),
  reward_applied_at timestamptz,
  qualifying_payment_id uuid,
  created_at timestamptz not null default now(),
  unique (referred_business_id)
);

create index if not exists referrals_referrer_business_id_idx
  on public.referrals (referrer_business_id);

create index if not exists referrals_status_reward_applied_at_idx
  on public.referrals (status, reward_applied_at);

alter table public.referrals enable row level security;

drop policy if exists referrals_member_select on public.referrals;
create policy referrals_member_select
  on public.referrals for select to authenticated
  using (public.is_business_member(referrer_business_id) or public.is_business_member(referred_business_id));

revoke all on public.referrals from anon, authenticated;
grant select on public.referrals to authenticated;
