import { NextResponse } from 'next/server'
import { requireBusinessMember } from '@/lib/auth'
import { appUrl, getCompanyPlan } from '@/lib/company'
import { getStripe } from '@/lib/payments'

export async function POST() {
  const auth = await requireBusinessMember({ roles: ['owner', 'manager'] })
  if (!auth.ok) return auth.response

  const company = await getCompanyPlan(auth.membership.businessId)
  if (!company?.stripe_customer_id) {
    return NextResponse.json({ error: 'No billing customer on file yet' }, { status: 400 })
  }

  const session = await getStripe().billingPortal.sessions.create({
    customer: company.stripe_customer_id,
    return_url: `${appUrl()}/dashboard/billing`,
  })

  return NextResponse.json({ url: session.url })
}
