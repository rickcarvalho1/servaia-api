-- Disable card surcharges for relaunch. The current toggle has no card-type or
-- state checks, so every business absorbs the 3.5% + $0.30 platform fee.
-- Review before running in production. Do not run this from the agent.

update public.service_companies
set surcharge_enabled = false
where surcharge_enabled is distinct from false;

alter table public.service_companies
  alter column surcharge_enabled set default false;
