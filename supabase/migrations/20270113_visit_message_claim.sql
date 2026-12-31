-- Let visit messages be claimed before send so two requests cannot both deliver.
-- Run after 20270112_repeat_visits.sql.
-- Do not run from the agent against production.

alter table public.visit_messages
  drop constraint if exists visit_messages_channel_check;

alter table public.visit_messages
  add constraint visit_messages_channel_check
  check (channel in ('sms', 'email', 'none', 'pending'));
