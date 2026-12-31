-- Team invites can use a phone number when there is no email.
-- Run after 20270103_quickbooks_exports.sql.
-- Additive and idempotent. Do not run from the agent against production.

alter table public.invite_tokens
  alter column email drop not null;

alter table public.invite_tokens
  add column if not exists phone text,
  add column if not exists full_name text;
