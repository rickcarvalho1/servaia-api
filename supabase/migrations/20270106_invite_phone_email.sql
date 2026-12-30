-- Phone-only team invites. The person enters an email when they join.
-- Run after 20270105_offline_payments.sql.
-- Additive and idempotent. Do not run from the agent against production.

alter table public.team_members
  alter column email drop not null;

alter table public.offline_payment_events
  add column if not exists request_id text;

create unique index if not exists offline_payment_events_request_uidx
  on public.offline_payment_events (payment_id, request_id)
  where request_id is not null;
