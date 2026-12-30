import { NextResponse } from 'next/server'
import { requireBusinessMember } from '@/lib/auth'
import { appUrl, getCompanyPlan } from '@/lib/company'
import { isProActive } from '@/lib/pro'
import { getStripe } from '@/lib/payments'
import { createAdminClient } from '@/lib/supabase/server'

export async function POST() {
  const auth = await requireBusinessMember({ roles: ['owner', 'manager'] })
  if (!auth.ok) return auth.response

  const { localPreviewEnabled } = await import('@/lib/local-preview')
  if (localPreviewEnabled()) {
    const admin = createAdminClient()
    await admin.from('service_companies').update({ plan: 'pro', subscription_status: 'active' }).eq('id', auth.membership.businessId)
    return NextResponse.json({ url: '/dashboard/settings/stripe-connect?first=1' })
  }

  const priceId = process.env.STRIPE_PRO_PRICE_ID
  if (!priceId) {
    return NextResponse.json({ error: 'Pro price is not configured' }, { status: 500 })
  }

  const company = await getCompanyPlan(auth.membership.businessId)
  if (!company) {
    return NextResponse.json({ error: 'Business not found' }, { status: 403 })
  }
  if (isProActive(company)) {
    return NextResponse.json({ error: 'This business is already on Servaia Pro' }, { status: 400 })
  }

  const stripe = getStripe()
  let customerId = company.stripe_customer_id
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: company.owner_email || auth.membership.email || undefined,
      name: company.company_name || company.name || undefined,
      metadata: {
        company_id: company.id,
        platform: 'servaia_pro',
      },
    })
    customerId = customer.id
    const admin = createAdminClient()
    await admin.from('service_companies').update({ stripe_customer_id: customerId }).eq('id', company.id)
  }

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer: customerId,
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${appUrl()}/dashboard/billing?upgraded=1`,
    cancel_url: `${appUrl()}/dashboard/billing`,
    metadata: {
      company_id: company.id,
      platform: 'servaia_pro',
    },
    subscription_data: {
      metadata: {
        company_id: company.id,
        platform: 'servaia_pro',
      },
    },
  })

  return NextResponse.json({ url: session.url })
}
