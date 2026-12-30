import { NextResponse } from 'next/server'
import Stripe from 'stripe'
import { createAdminClient } from '@/lib/supabase/server'
import { requireBusinessMember } from '@/lib/auth'

function getStripe() { return new Stripe(process.env.STRIPE_SECRET_KEY!, { apiVersion: '2026-04-22.dahlia' }) }

function getStatus(account: Stripe.Account) {
  if (account.charges_enabled && account.payouts_enabled) return 'active'
  if (account.requirements?.disabled_reason || (account.requirements?.currently_due?.length ?? 0) > 0) return 'restricted'
  return 'pending'
}

function getOrigin(request: Request) {
  const host = request.headers.get('host')
  const forwardedProto = request.headers.get('x-forwarded-proto')
  const protocol = forwardedProto || 'https'
  return process.env.NEXT_PUBLIC_APP_URL || (host ? `${protocol}://${host}` : 'http://localhost:3000')
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url)
    const accountId = url.searchParams.get('account') || url.searchParams.get('stripe_account')

    if (!accountId) {
      return NextResponse.json({ error: 'Missing Stripe account identifier' }, { status: 400 })
    }

    const auth = await requireBusinessMember({ roles: ['owner', 'manager'] })
    if (!auth.ok) {
      const origin = getOrigin(request)
      return NextResponse.redirect(`${origin}/login`)
    }

    const account = await getStripe().accounts.retrieve(accountId, { expand: ['external_accounts'] })
    const status = getStatus(account as Stripe.Account)
    const bank = (account.external_accounts?.data || []).find((row) => row.object === 'bank_account') as Stripe.BankAccount | undefined
    const metadataBusinessId = account.metadata?.business_id as string | undefined

    if (metadataBusinessId && metadataBusinessId !== auth.membership.businessId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const admin = createAdminClient()
    const { data: company } = await admin
      .from('service_companies')
      .select('id, stripe_account_id')
      .eq('id', auth.membership.businessId)
      .single()

    if (company?.stripe_account_id && company.stripe_account_id !== accountId) {
      return NextResponse.json({ error: 'Stripe account does not match this business' }, { status: 403 })
    }

    await admin
      .from('service_companies')
      .update({ stripe_account_id: accountId, stripe_connect_status: status, payout_bank_last4: bank?.last4 || null })
      .eq('id', auth.membership.businessId)

    if (status === 'active') {
      const { collectHeldQuoteDeposits } = await import('@/lib/quote-payments')
      await collectHeldQuoteDeposits(auth.membership.businessId)
    }

    const origin = getOrigin(request)
    const { safeConnectReturnPath } = await import('@/lib/payouts')
    const returnTo = safeConnectReturnPath(url.searchParams.get('returnTo'))
    return NextResponse.redirect(`${origin}${returnTo || '/dashboard/settings/stripe-connect?success=true'}`)
  } catch (err: any) {
    console.error('Stripe Connect callback error:', err)
    return NextResponse.json({ error: err.message || 'Unable to update Stripe status' }, { status: 500 })
  }
}
