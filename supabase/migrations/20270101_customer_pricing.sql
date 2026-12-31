-- Customer prices: one row per customer and service.
-- Run after 20261231_prospect_consent.sql.
-- Additive and idempotent. Do not run from the agent against production.
--
-- Before adding the unique constraint, this file checks for duplicates.
-- If duplicates exist it stops so they can be reviewed:
--   select customer_id, service_id, count(*)
--   from public.customer_services
--   group by 1, 2
--   having count(*) > 1;

alter table public.customer_services
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if exists (
    select 1
    from public.customer_services
    group by customer_id, service_id
    having count(*) > 1
  ) then
    raise exception 'Duplicate customer_services rows exist. Deduplicate before adding the unique constraint.';
  end if;
end $$;

create unique index if not exists customer_services_customer_service_uidx
  on public.customer_services (customer_id, service_id);

alter table public.service_companies
  add column if not exists timezone text,
  add column if not exists allow_crew_price_edits boolean not null default false;

grant select, insert, update, delete on public.customer_services to authenticated;
