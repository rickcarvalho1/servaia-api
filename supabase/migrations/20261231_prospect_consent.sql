-- Prospect SMS consent, STOP opt-out, and email unsubscribe.
-- Review before running. Do not run this from the agent against production.
--
-- Run after 20261230_quotes.sql.
-- Existing prospects default to no SMS consent. Consent is never inferred
-- from a phone number.

alter table public.prospects
  add column if not exists sms_consent boolean not null default false;

alter table public.prospects
  add column if not exists sms_consent_at timestamptz;

alter table public.prospects
  add column if not exists sms_consent_source text;

alter table public.prospects
  add column if not exists sms_opted_out boolean not null default false;

alter table public.prospects
  add column if not exists sms_opted_out_at timestamptz;

alter table public.prospects
  add column if not exists email_unsubscribed boolean not null default false;

alter table public.prospects
  add column if not exists email_unsubscribed_at timestamptz;

alter table public.sequence_log
  add column if not exists day integer;

alter table public.sequence_log
  add column if not exists status text;

update public.prospects
set sms_consent = false
where sms_consent is distinct from false
  and sms_consent_at is null
  and sms_consent_source is null;

create unique index if not exists sequence_log_prospect_day_sent_uidx
  on public.sequence_log (prospect_id, day)
  where status = 'sent' and day is not null;

alter table public.prospects enable row level security;
alter table public.sequence_log enable row level security;

revoke all on public.prospects, public.sequence_log from anon, authenticated;
