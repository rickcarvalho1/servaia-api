-- Servaia production security migration.
-- Execute this ENTIRE file as a single transaction. Do not split it.
-- Do not run from the agent. Review, back up, then apply after the matching app code is deployed.
-- Idempotent: safe to re-run. Re-running replaces policies created here.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.is_business_member(bid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.team_members
    where user_id = auth.uid()
      and active = true
      and business_id = bid
  );
$$;

create or replace function public.is_business_owner(bid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.team_members
    where user_id = auth.uid()
      and active = true
      and business_id = bid
      and role = 'owner'
  );
$$;

revoke all on function public.is_business_member(uuid) from public, anon;
revoke all on function public.is_business_owner(uuid) from public, anon;
grant execute on function public.is_business_member(uuid) to authenticated;
grant execute on function public.is_business_owner(uuid) to authenticated;

-- Price helpers must not be callable anonymously. They stay SECURITY INVOKER,
-- so RLS on services / customer_services still scopes the rows they touch.
do $$
declare
  fn text;
begin
  foreach fn in array array[
    'raise_default_prices_pct(uuid, numeric)',
    'raise_override_prices_pct(uuid, numeric)',
    'raise_all_prices_pct(uuid, numeric)',
    'raise_default_prices_flat(uuid, numeric)'
  ]
  loop
    if exists (
      select 1
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.oid = to_regprocedure('public.' || fn)
    ) then
      execute format('alter function public.%s set search_path = public', fn);
      execute format('revoke all on function public.%s from public, anon', fn);
      execute format('grant execute on function public.%s to authenticated', fn);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Enable RLS and drop every existing public policy on app tables
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'service_companies',
    'team_members',
    'customers',
    'services',
    'customer_services',
    'payments',
    'job_services',
    'photos',
    'auth_tokens',
    'invite_tokens',
    'prospects',
    'sequence_log',
    'prospect_replies'
  ]
  loop
    if exists (
      select 1 from information_schema.tables
      where table_schema = 'public' and table_name = t
    ) then
      execute format('alter table public.%I enable row level security', t);
    end if;
  end loop;
end $$;

do $$
declare
  r record;
begin
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'service_companies','team_members','customers','services','customer_services',
        'payments','job_services','photos','auth_tokens','invite_tokens',
        'prospects','sequence_log','prospect_replies'
      )
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Tenant policies
-- ---------------------------------------------------------------------------

create policy service_companies_member_select
  on public.service_companies for select to authenticated
  using (public.is_business_member(id));

create policy service_companies_member_update
  on public.service_companies for update to authenticated
  using (public.is_business_member(id))
  with check (public.is_business_member(id));

create policy team_members_member_select
  on public.team_members for select to authenticated
  using (public.is_business_member(business_id) or user_id = auth.uid());

-- Owners may only flip active on non-owner rows. Role and user_id stay server-only.
create policy team_members_owner_update
  on public.team_members for update to authenticated
  using (public.is_business_owner(business_id) and role <> 'owner')
  with check (public.is_business_owner(business_id) and role <> 'owner');

create policy customers_member_all
  on public.customers for all to authenticated
  using (public.is_business_member(business_id))
  with check (public.is_business_member(business_id));

create policy services_member_all
  on public.services for all to authenticated
  using (public.is_business_member(business_id))
  with check (public.is_business_member(business_id));

create policy customer_services_member_all
  on public.customer_services for all to authenticated
  using (
    exists (
      select 1 from public.customers c
      where c.id = customer_id and public.is_business_member(c.business_id)
    )
  )
  with check (
    exists (
      select 1
      from public.customers c
      join public.services s on s.id = service_id
      where c.id = customer_id
        and s.business_id = c.business_id
        and public.is_business_member(c.business_id)
    )
  );

-- Payments, job lines, and photos are written by service-role API routes.
create policy payments_member_select
  on public.payments for select to authenticated
  using (public.is_business_member(business_id));

create policy job_services_member_select
  on public.job_services for select to authenticated
  using (
    exists (
      select 1 from public.payments p
      where p.id = job_id and public.is_business_member(p.business_id)
    )
  );

create policy photos_member_select
  on public.photos for select to authenticated
  using (public.is_business_member(business_id));

-- auth_tokens, invite_tokens, prospects, sequence_log, prospect_replies:
-- RLS on, no client policies. Server routes use the service role.

-- ---------------------------------------------------------------------------
-- Views must honor the caller's RLS and must not be a write path around it
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (
    select 1 from information_schema.views
    where table_schema = 'public' and table_name = 'jobs'
  ) then
    execute 'alter view public.jobs set (security_invoker = true)';
  end if;
  if exists (
    select 1 from information_schema.views
    where table_schema = 'public' and table_name = 'customer_pricing'
  ) then
    execute 'alter view public.customer_pricing set (security_invoker = true)';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Grants: revoke broad defaults, then grant only what the app needs
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

revoke truncate, references, trigger, maintain on all tables in schema public from authenticated;

revoke all on public.auth_tokens, public.invite_tokens, public.prospects,
  public.sequence_log, public.prospect_replies from authenticated;

revoke insert, update, delete on public.payments, public.job_services, public.photos
  from authenticated;
grant select on public.payments, public.job_services, public.photos to authenticated;

revoke insert, update, delete on public.team_members from authenticated;
grant select on public.team_members to authenticated;
grant update (active) on public.team_members to authenticated;

revoke insert, update, delete on public.service_companies from authenticated;
grant select on public.service_companies to authenticated;
grant update (
  logo_url,
  company_name,
  role_name_owner,
  role_name_manager,
  role_name_tech,
  tax_enabled,
  tax_percentage,
  onboarding_dismissed
) on public.service_companies to authenticated;

grant select, insert, update, delete on public.customers, public.services, public.customer_services
  to authenticated;

do $$
begin
  if exists (
    select 1 from information_schema.views
    where table_schema = 'public' and table_name = 'jobs'
  ) then
    execute 'revoke all on public.jobs from anon, authenticated';
    execute 'grant select on public.jobs to authenticated';
  end if;
  if exists (
    select 1 from information_schema.views
    where table_schema = 'public' and table_name = 'customer_pricing'
  ) then
    execute 'revoke all on public.customer_pricing from anon, authenticated';
    execute 'grant select on public.customer_pricing to authenticated';
  end if;
end $$;

alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon;

-- supabase_admin defaults are also broad. This may no-op if the migration role
-- cannot change that role's defaults.
do $$
begin
  execute 'alter default privileges for role supabase_admin in schema public revoke all on tables from anon, authenticated';
  execute 'alter default privileges for role supabase_admin in schema public revoke all on sequences from anon, authenticated';
  execute 'alter default privileges for role supabase_admin in schema public revoke execute on functions from anon';
exception
  when insufficient_privilege then
    raise notice 'Could not change supabase_admin default privileges';
end $$;

-- ---------------------------------------------------------------------------
-- Storage: keep public reads used by the app, stop cross-business logo writes
-- Current logo object names are `${businessId}_${timestamp}.ext`.
-- ---------------------------------------------------------------------------

drop policy if exists "authenticated users can update logos" on storage.objects;
drop policy if exists "authenticated users can upload logos" on storage.objects;
drop policy if exists "company logos member upload" on storage.objects;
drop policy if exists "company logos member update" on storage.objects;

create policy "company logos member upload"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'company-logos'
    and exists (
      select 1 from public.team_members tm
      where tm.user_id = auth.uid()
        and tm.active = true
        and name like tm.business_id::text || '_%'
    )
  );

create policy "company logos member update"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'company-logos'
    and exists (
      select 1 from public.team_members tm
      where tm.user_id = auth.uid()
        and tm.active = true
        and name like tm.business_id::text || '_%'
    )
  )
  with check (
    bucket_id = 'company-logos'
    and exists (
      select 1 from public.team_members tm
      where tm.user_id = auth.uid()
        and tm.active = true
        and name like tm.business_id::text || '_%'
    )
  );

-- ---------------------------------------------------------------------------
-- Payment id uniqueness and surcharge lock
-- ---------------------------------------------------------------------------

create unique index if not exists payments_stripe_charge_id_uidx
  on public.payments (stripe_charge_id)
  where stripe_charge_id is not null;

update public.service_companies
set surcharge_enabled = false
where surcharge_enabled is distinct from false;

alter table public.service_companies
  alter column surcharge_enabled set default false;

create or replace function public.force_surcharge_disabled()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.surcharge_enabled := false;
  return new;
end;
$$;

drop trigger if exists force_surcharge_disabled on public.service_companies;
create trigger force_surcharge_disabled
  before insert or update on public.service_companies
  for each row
  execute function public.force_surcharge_disabled();

revoke all on function public.force_surcharge_disabled() from public, anon, authenticated;

comment on function public.is_business_member(uuid) is
  'Returns true when auth.uid() is an active team member of the given business.';
comment on function public.is_business_owner(uuid) is
  'Returns true when auth.uid() is an active owner of the given business.';
