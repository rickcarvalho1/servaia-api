import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { loadJobPayToken } from '@/lib/job-pay'
import { localPreviewEnabled } from '@/lib/local-preview'

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const loaded = await loadJobPayToken(token)
  if (!loaded.ok) return NextResponse.json({ error: loaded.error }, { status: 401 })
  const body = await request.json()
  if (!body.consent) {
    return NextResponse.json({ error: 'Agree to save the card before continuing.' }, { status: 400 })
  }
  const admin = createAdminClient()
  if (localPreviewEnabled()) {
    await admin.from('customers').update({
      card_status: 'active',
      card_brand: 'visa',
      card_last4: '4242',
    }).eq('id', loaded.row.customer_id)
    if (body.smsOptIn) {
      const { recordSmsOptIn } = await import('@/lib/sms-opt-in-server')
      await recordSmsOptIn({
        customerId: loaded.row.customer_id,
        source: 'pay',
        smsOptIn: true,
        phone: body.smsPhone,
        businessName: 'your service business',
      })
    }
    await admin.from('customers').update({
      standing_tip_percent: body.standingTipPercent || null,
      standing_tip_cents: body.standingTipCents || null,
    }).eq('id', loaded.row.customer_id)
    const { data: job } = await admin.from('payments').select('id, customers').eq('id', loaded.row.job_id).maybeSingle()
    if (job?.customers) {
      await admin.from('payments').update({
        customers: { ...job.customers, card_status: 'active', card_brand: 'visa', card_last4: '4242' },
      }).eq('id', loaded.row.job_id)
    }
    const tipCents = Math.round(Number(body.tipCents) || 0)
    if (tipCents < 0 || tipCents > 50_000) {
      return NextResponse.json({ error: 'Enter a valid tip amount.' }, { status: 400 })
    }
    if (tipCents > 0) {
      await admin.from('payments').update({ pending_tip_cents: tipCents }).eq('id', loaded.row.job_id)
    }
    await admin.from('job_pay_tokens').update({ used_at: new Date().toISOString() }).eq('token', token)
    return NextResponse.json({ success: true, charged: false })
  }
  return NextResponse.json({ error: 'Use the secure card form to save the card.' }, { status: 400 })
}
