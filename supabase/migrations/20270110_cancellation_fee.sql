-- Optional cancellation fee. Off by default.
-- Run after 20270109_tips.sql.
-- Additive and idempotent. Do not run from the agent against production.

alter table public.service_companies
  add column if not exists cancellation_fee_enabled boolean not null default false,
  add column if not exists cancellation_fee_type text not null default 'flat',
  add column if not exists cancellation_fee_amount numeric not null default 0,
  add column if not exists cancellation_notice_hours integer not null default 24;

alter table public.payments
  add column if not exists cancellation_fee_amount numeric not null default 0,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancellation_fee_status text;
