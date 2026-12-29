import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireJobAccess } from '@/lib/auth'
import { chargeIdempotencyKey, getStripe } from '@/lib/payments'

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

    const stripe = getStripe()
    const refund = await stripe.refunds.create(
      {
        payment_intent: stripeChargeId,
        reverse_transfer: true,
        refund_application_fee: true,
      },
      { idempotencyKey: chargeIdempotencyKey('refund', jobId) },
    )

    if (refund.status !== 'succeeded' && refund.status !== 'pending') {
      return NextResponse.json({ error: 'Refund failed' }, { status: 400 })
    }

    const admin = createAdminClient()
    await admin
      .from('payments')
      .update({ payment_status: 'refunded' })
      .eq('id', jobId)
      .eq('business_id', access.membership.businessId)

    return NextResponse.json({ success: true, refundId: refund.id })
  } catch (err: any) {
    console.error('Refund error:', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
