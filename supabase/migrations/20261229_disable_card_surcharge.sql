-- Surcharge disable is included in 20261228_tighten_rls.sql.
-- This file remains idempotent if it is run on its own after that migration.

update public.service_companies
set surcharge_enabled = false
where surcharge_enabled is distinct from false;

alter table public.service_companies
  alter column surcharge_enabled set default false;
