-- First-touch signup attribution for ads reporting.
-- Run after 20270116_card_link_email.sql.
-- Additive and idempotent. Do not run from the agent against production.
-- Apply this file in the Supabase SQL editor after the matching app code is deployed.

alter table public.service_companies
  add column if not exists signup_utm_source text,
  add column if not exists signup_utm_medium text,
  add column if not exists signup_utm_campaign text,
  add column if not exists signup_utm_content text,
  add column if not exists signup_utm_term text,
  add column if not exists signup_fbclid text,
  add column if not exists signup_fbc text,
  add column if not exists signup_fbp text,
  add column if not exists signup_gclid text,
  add column if not exists signup_referrer text,
  add column if not exists signup_landing_page text,
  add column if not exists signup_captured_at timestamptz,
  add column if not exists signup_conversion_event_id text;

create index if not exists service_companies_signup_utm_campaign_idx
  on public.service_companies (signup_utm_source, signup_utm_campaign, signup_utm_content);

create or replace view public.signup_attribution_report
with (security_invoker = true)
as
select
  sc.id as business_id,
  coalesce(nullif(sc.company_name, ''), nullif(sc.name, ''), 'Untitled business') as business_name,
  sc.owner_email,
  sc.created_at as signed_up_at,
  coalesce(
    nullif(sc.signup_utm_source, ''),
    case
      when sc.signup_fbclid is not null then 'meta'
      when sc.signup_gclid is not null then 'google'
      when sc.signup_referrer is not null then 'referral'
      else 'direct'
    end
  ) as source,
  coalesce(
    nullif(sc.signup_utm_medium, ''),
    case
      when sc.signup_fbclid is not null then 'paid_social'
      when sc.signup_gclid is not null then 'cpc'
      else 'none'
    end
  ) as medium,
  coalesce(nullif(sc.signup_utm_campaign, ''), 'none') as campaign,
  coalesce(nullif(sc.signup_utm_content, ''), 'none') as ad,
  sc.signup_utm_term as term,
  sc.signup_landing_page as landing_page,
  sc.signup_referrer as referrer,
  (sc.stripe_account_id is not null and sc.stripe_connect_status = 'active') as payouts_connected,
  first_charge.first_live_card_charge_at,
  (first_charge.first_live_card_charge_at is not null) as completed_first_live_card_charge
from public.service_companies sc
left join lateral (
  select min(stamp) as first_live_card_charge_at
  from (
    select coalesce(p.completed_at, p.paid_at, p.created_at::timestamptz) as stamp
    from public.payments p
    where p.business_id = sc.id
      and p.payment_status in ('charged', 'succeeded')
      and p.stripe_charge_id is not null
      and coalesce(p.payment_method_type, 'card') not in ('us_bank_account', 'cash', 'check')
    union all
    select q.deposit_paid_at as stamp
    from public.quotes q
    where q.business_id = sc.id
      and q.deposit_status = 'paid'
      and q.deposit_payment_intent_id is not null
      and q.deposit_paid_at is not null
  ) charges
) first_charge on true;

revoke all on public.signup_attribution_report from public, anon, authenticated;
grant select on public.signup_attribution_report to service_role;

notify pgrst, 'reload schema';
