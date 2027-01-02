import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireBusinessMember, type BusinessMembership, type TeamRole } from '@/lib/auth'
import {
  canAddCustomers,
  customerCapMessage,
  isProActive,
  requireProMessage,
  type PlanCompany,
} from '@/lib/pro'

export const COMPANY_PLAN_SELECT =
  'id, name, company_name, owner_email, owner_phone, owner_name, plan, subscription_status, stripe_customer_id, stripe_subscription_id, pro_current_period_end, stripe_account_id, stripe_connect_status, surcharge_enabled, surcharge_percentage, google_review_url, review_requests_enabled, payment_notice, timezone'

export type CompanyPlanRow = PlanCompany & {
  id: string
  name: string | null
  company_name: string | null
  owner_email: string | null
  owner_phone?: string | null
  owner_name: string | null
  stripe_customer_id: string | null
  stripe_account_id: string | null
  stripe_connect_status: string | null
  charges_enabled?: boolean | null
  surcharge_enabled?: boolean | null
  surcharge_percentage?: number | string | null
  google_review_url?: string | null
  review_requests_enabled?: boolean | null
  payment_notice?: string | null
  timezone?: string | null
}

export async function getCompanyPlan(businessId: string): Promise<CompanyPlanRow | null> {
  const admin = createAdminClient()
  const { data } = await admin
    .from('service_companies')
    .select(COMPANY_PLAN_SELECT)
    .eq('id', businessId)
    .maybeSingle()
  return (data as CompanyPlanRow | null) ?? null
}

export async function requireProAccess(options?: { roles?: TeamRole[]; feature?: string }) {
  const auth = await requireBusinessMember(options?.roles ? { roles: options.roles } : undefined)
  if (!auth.ok) return auth

  const company = await getCompanyPlan(auth.membership.businessId)
  if (!company) {
    return { ok: false as const, response: NextResponse.json({ error: 'Business not found' }, { status: 403 }) }
  }

  if (!isProActive(company)) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          error: requireProMessage(options?.feature || 'This feature'),
          upgradeRequired: true,
        },
        { status: 402 },
      ),
    }
  }

  return { ok: true as const, membership: auth.membership, company }
}

export async function countBusinessCustomers(businessId: string): Promise<number> {
  const admin = createAdminClient()
  const { count } = await admin
    .from('customers')
    .select('id', { count: 'exact', head: true })
    .eq('business_id', businessId)
  return count ?? 0
}

export async function assertCanAddCustomers(
  membership: BusinessMembership,
  adding = 1,
): Promise<{ ok: true; company: CompanyPlanRow; currentCount: number } | { ok: false; response: NextResponse }> {
  const company = await getCompanyPlan(membership.businessId)
  if (!company) {
    return { ok: false, response: NextResponse.json({ error: 'Business not found' }, { status: 403 }) }
  }

  const currentCount = await countBusinessCustomers(membership.businessId)
  if (!canAddCustomers(company, currentCount, adding)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: customerCapMessage(currentCount),
          upgradeRequired: true,
          customerCount: currentCount,
          customerLimit: 10,
        },
        { status: 402 },
      ),
    }
  }

  return { ok: true, company, currentCount }
}

export function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || 'https://app.servaiapay.com').replace(/\/$/, '')
}
