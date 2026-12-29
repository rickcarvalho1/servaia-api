-- Tighten Row Level Security for Servaia.
-- DO NOT run this blindly against production without reviewing current policies.
-- Service role (used by API routes) bypasses RLS. Browser clients use the anon key
-- plus the signed-in user's JWT, so these policies are the last line of defense.

-- Helper: signed-in user belongs to the business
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

revoke all on function public.is_business_member(uuid) from public;
grant execute on function public.is_business_member(uuid) to authenticated;

-- Enable RLS on application tables. Existing overly-broad policies should be dropped first.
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

-- Drop common overly-broad policy names if they exist. Review live policies in
-- Supabase before applying; names in production may differ.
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

-- service_companies: members can read/update their own company. Inserts happen server-side.
create policy service_companies_member_select
  on public.service_companies for select to authenticated
  using (public.is_business_member(id));

create policy service_companies_member_update
  on public.service_companies for update to authenticated
  using (public.is_business_member(id))
  with check (public.is_business_member(id));

-- team_members: members can read teammates; owners/managers manage via app, but
-- writes that change membership should go through authenticated member of same business.
create policy team_members_member_select
  on public.team_members for select to authenticated
  using (public.is_business_member(business_id) or user_id = auth.uid());

create policy team_members_member_update
  on public.team_members for update to authenticated
  using (public.is_business_member(business_id))
  with check (public.is_business_member(business_id));

-- customers
create policy customers_member_all
  on public.customers for all to authenticated
  using (public.is_business_member(business_id))
  with check (public.is_business_member(business_id));

-- services
create policy services_member_all
  on public.services for all to authenticated
  using (public.is_business_member(business_id))
  with check (public.is_business_member(business_id));

-- customer_services: scoped through the parent customer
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
      select 1 from public.customers c
      where c.id = customer_id and public.is_business_member(c.business_id)
    )
  );

-- payments / jobs
create policy payments_member_all
  on public.payments for all to authenticated
  using (public.is_business_member(business_id))
  with check (public.is_business_member(business_id));

-- job_services
create policy job_services_member_all
  on public.job_services for all to authenticated
  using (
    exists (
      select 1 from public.payments p
      where p.id = job_id and public.is_business_member(p.business_id)
    )
  )
  with check (
    exists (
      select 1 from public.payments p
      where p.id = job_id and public.is_business_member(p.business_id)
    )
  );

-- photos
create policy photos_member_all
  on public.photos for all to authenticated
  using (public.is_business_member(business_id))
  with check (public.is_business_member(business_id));

-- auth_tokens and invite_tokens: no anon/authenticated access. API uses service role.
-- prospects / sequence_log / prospect_replies: admin-only via service role. No client policies.

-- Unique payment intent ids so a retried webhook cannot create a second payment row.
create unique index if not exists payments_stripe_charge_id_uidx
  on public.payments (stripe_charge_id)
  where stripe_charge_id is not null;

comment on function public.is_business_member(uuid) is
  'Returns true when auth.uid() is an active team member of the given business.';
