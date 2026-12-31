import { NextResponse } from 'next/server'
import Stripe from 'stripe'
import { createAdminClient } from '@/lib/supabase/server'
import { requireBusinessMember } from '@/lib/auth'
import { buildExpressAccountCreateParams } from '@/lib/stripe-connect'

function getStripe() { return new Stripe(process.env.STRIPE_SECRET_KEY!, { apiVersion: '2026-04-22.dahlia' }) }

function getOrigin(request: Request) {
  const host = request.headers.get('host')
  const forwardedProto = request.headers.get('x-forwarded-proto')
  const protocol = forwardedProto || 'https'
  return process.env.NEXT_PUBLIC_APP_URL || (host ? `${protocol}://${host}` : 'http://localhost:3000')
}

export async function POST(request: Request) {
  try {
    const auth = await requireBusinessMember({ roles: ['owner', 'manager'] })
    if (!auth.ok) return auth.response

    const supabase = createAdminClient()
    const body = await request.json().catch(() => ({}))
    const { safeConnectReturnPath } = await import('@/lib/payouts')
    const returnTo = safeConnectReturnPath(body.returnTo)
    const { localPreviewEnabled } = await import('@/lib/local-preview')
    if (localPreviewEnabled()) {
      const pending = body.previewPending === true
      await supabase
        .from('service_companies')
        .update({ stripe_account_id: 'acct_preview', stripe_connect_status: pending ? 'pending' : 'active' })
        .eq('id', auth.membership.businessId)
      if (!pending) {
        const { collectHeldQuoteDeposits } = await import('@/lib/quote-payments')
        await collectHeldQuoteDeposits(auth.membership.businessId)
      }
      return NextResponse.json({ url: returnTo || (pending ? '/dashboard/jobs/new' : '/dashboard/customers/new?first=1') })
    }

    const { data: company, error: companyError } = await supabase
      .from('service_companies')
      .select('id, name, stripe_account_id')
      .eq('id', auth.membership.businessId)
      .single()

    if (companyError || !company) {
      return NextResponse.json({ error: 'Business not found' }, { status: 404 })
    }

    let stripeAccountId = company.stripe_account_id

    if (!stripeAccountId) {
      const account = await getStripe().accounts.create(
        buildExpressAccountCreateParams({
          email: auth.membership.user.email,
          businessId: company.id,
          businessName: company.name,
        }),
      )

      stripeAccountId = account.id
      await supabase
        .from('service_companies')
        .update({ stripe_account_id: stripeAccountId, stripe_connect_status: 'pending' })
        .eq('id', company.id)
    }

    const origin = getOrigin(request)
    const returnQuery = returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ''
    const accountLink = await getStripe().accountLinks.create({
      account: stripeAccountId,
      refresh_url: `${origin}/dashboard/settings/stripe-connect`,
      return_url: `${origin}/api/stripe/connect/callback?account=${stripeAccountId}${returnQuery}`,
      type: 'account_onboarding',
    })

    return NextResponse.json({ url: accountLink.url })
  } catch (err: any) {
    console.error('Stripe Connect create error:', err)
    return NextResponse.json({ error: err.message || 'Unable to create Stripe Connect link' }, { status: 500 })
  }
}
