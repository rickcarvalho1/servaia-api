import { NextResponse } from 'next/server'
import { requireBusinessMember } from '@/lib/auth'
import { countBusinessCustomers, getCompanyPlan } from '@/lib/company'
import { FREE_CUSTOMER_LIMIT, isProActive, PRO_PRICE_DOLLARS } from '@/lib/pro'

export async function GET() {
  const auth = await requireBusinessMember()
  if (!auth.ok) return auth.response

  const company = await getCompanyPlan(auth.membership.businessId)
  if (!company) {
    return NextResponse.json({ error: 'Business not found' }, { status: 403 })
  }

  const customerCount = await countBusinessCustomers(auth.membership.businessId)
  const pro = isProActive(company)

  return NextResponse.json({
    plan: pro ? 'pro' : 'free',
    proActive: pro,
    subscriptionStatus: company.subscription_status,
    currentPeriodEnd: company.pro_current_period_end,
    customerCount,
    customerLimit: pro ? null : FREE_CUSTOMER_LIMIT,
    proPrice: PRO_PRICE_DOLLARS,
    canManageBilling: auth.membership.role === 'owner' || auth.membership.role === 'manager',
    reviewRequestsEnabled: Boolean(company.review_requests_enabled),
    googleReviewUrl: company.google_review_url || '',
  })
}
