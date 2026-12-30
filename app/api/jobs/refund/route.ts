import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireJobAccess } from '@/lib/auth'
import { chargeIdempotencyKey, getStripe } from '@/lib/payments'
import { loadQuoteForJob, refundQuoteDeposit } from '@/lib/quote-payments'
import { quoteChargeKey } from '@/lib/quotes'

export async function POST(req: NextRequest) {
  try {
    const { jobId, stripeChargeId } = await req.json()

    if (!jobId || !stripeChargeId) {
      return NextResponse.json({ error: 'jobId and stripeChargeId required' }, { status: 400 })
    }

    const access = await requireJobAccess(jobId)
    if (!access.ok) return access.response

    if (access.membership.role !== 'owner' && access.membership.role !== 'manager') {
      return NextResponse.json({ error: 'Only owners and managers can issue refunds' }, { status: 403 })
    }

    if (access.job.stripe_charge_id && access.job.stripe_charge_id !== stripeChargeId) {
      return NextResponse.json({ error: 'Charge does not match this job' }, { status: 400 })
    }

    if (access.job.payment_status === 'refunded') {
      return NextResponse.json({ success: true, alreadyRefunded: true })
    }

    const adminForQuote = createAdminClient()
    const quote = await loadQuoteForJob(adminForQuote, {
      id: jobId,
      quote_id: (access.job as { quote_id?: string | null }).quote_id,
    })

    const stripe = getStripe()
    const refund = await stripe.refunds.create(
      {
        payment_intent: stripeChargeId,
        reverse_transfer: true,
        refund_application_fee: false,
      },
      { idempotencyKey: quote?.id ? quoteChargeKey('refund-balance', jobId) : chargeIdempotencyKey('refund', jobId) },
    )

    if (refund.status !== 'succeeded' && refund.status !== 'pending') {
      return NextResponse.json({ error: 'Refund failed' }, { status: 400 })
    }

    const admin = createAdminClient()
    await admin
      .from('payments')
      .update({
        payment_status: 'refunded',
        refunded_at: new Date().toISOString(),
        amount_refunded: Number(access.job.amount || 0),
      })
      .eq('id', jobId)
      .eq('business_id', access.membership.businessId)

    if (quote?.deposit_status === 'paid' && quote.deposit_payment_intent_id && quote.deposit_payment_intent_id !== stripeChargeId) {
      await refundQuoteDeposit(admin, quote.id, access.membership.businessId)
    } else     if (quote?.deposit_payment_intent_id === stripeChargeId) {
      await admin.from('quotes').update({ deposit_status: 'refunded' }).eq('id', quote.id)
    }

    try {
      const { sendCustomerReceipt } = await import('@/lib/receipts')
      await sendCustomerReceipt({
        businessId: access.membership.businessId,
        customerId: access.job.customer_id,
        paymentId: jobId,
        kind: 'refund',
        amount: Number(access.job.amount || 0).toFixed(2),
        services: 'Service',
        date: (await import('@/lib/timezone')).formatBusinessDate(new Date(), (await import('@/lib/timezone')).resolveTimeZone((await (await import('@/lib/supabase/server')).createAdminClient().from('service_companies').select('timezone').eq('id', access.membership.businessId).maybeSingle()).data?.timezone)),
      })
    } catch (err) {
      console.error('Refund confirmation failed', err)
    }

    return NextResponse.json({ success: true, refundId: refund.id })
  } catch (err: any) {
    console.error('Refund error:', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
