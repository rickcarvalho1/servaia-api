-- Record when and where a customer opted in to Servaia texts.
-- Run after 20270113_visit_message_claim.sql.
-- Do not run from the agent against production.

alter table public.customers
  add column if not exists sms_opt_in_at timestamptz,
  add column if not exists sms_opt_in_source text,
  add column if not exists sms_opt_in_text_version text,
  add column if not exists sms_opted_out_at timestamptz,
  add column if not exists sms_confirmation_sent_at timestamptz;

create index if not exists customers_phone_idx on public.customers (phone);
