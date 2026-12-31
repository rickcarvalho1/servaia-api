-- Cash, check, and other offline payments.
-- Run after 20270104_team_invite_phone.sql.
-- Additive and idempotent. Do not run from the agent against production.
-- Existing manual_collection rows become needs_review. They are not assumed paid or unpaid.

alter table public.payments
  add column if not exists amount_received numeric not null default 0,
  add column if not exists paid_at timestamptz,
  add column if not exists paid_method text,
  add column if not exists paid_note text,
  add column if not exists paid_by uuid,
  add column if not exists paid_by_name text;

create table if not exists public.offline_payment_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.service_companies(id) on delete cascade,
  payment_id uuid not null references public.payments(id) on delete cascade,
  kind text not null check (kind in ('receipt', 'undo', 'review')),
  method text,
  amount numeric not null default 0,
  received_on date,
  note text,
  recorded_by uuid,
  recorded_by_name text,
  created_at timestamptz not null default now()
);

create index if not exists offline_payment_events_payment_idx
  on public.offline_payment_events (payment_id, created_at desc);

alter table public.offline_payment_events enable row level security;

drop policy if exists offline_payment_events_member_select on public.offline_payment_events;
create policy offline_payment_events_member_select
  on public.offline_payment_events for select to authenticated
  using (public.is_business_member(business_id));

revoke all on public.offline_payment_events from anon, authenticated;
grant select on public.offline_payment_events to authenticated;

update public.payments
set payment_status = 'needs_review'
where payment_status = 'manual_collection';
