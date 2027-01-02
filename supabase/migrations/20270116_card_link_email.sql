-- Record when a customer was emailed a save-card link.
-- Run after 20270115_service_companies_owner_id.sql.
-- Additive and idempotent. Do not run from the agent against production.

alter table public.customers
  add column if not exists card_link_sent_at timestamptz,
  add column if not exists card_link_email text,
  add column if not exists create_request_id text;

create unique index if not exists customers_business_create_request_uidx
  on public.customers (business_id, create_request_id)
  where create_request_id is not null;
