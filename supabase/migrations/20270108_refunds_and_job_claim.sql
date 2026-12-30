-- Refund dates and a completion claim so two finishes cannot charge twice.
-- Run after 20270107_receipts_and_job_pay.sql.
-- Additive and idempotent. Do not run from the agent against production.

alter table public.payments
  add column if not exists refunded_at timestamptz,
  add column if not exists amount_refunded numeric not null default 0,
  add column if not exists completion_claimed_at timestamptz;
