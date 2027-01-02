import { createAdminClient } from '@/lib/supabase/server'
import { chargeAccepted, chargeCustomerOnFile } from '@/lib/charges'
import { centsToDollars, dollarsToCents } from '@/lib/fees'
import { getCompanyPlan } from '@/lib/company'
import { chargeCompanyFields } from '@/lib/payouts'
import { refreshPayoutGate } from '@/lib/payouts-server'
import { cancellationFeeCents, cancellationReceiptText, cancellationWindowOpen } from '@/lib/cancellation'
import { sendEmail, sendSMS } from '@/lib/notifications'

export async function cancelJob(params: { jobId: string; businessId: string; action: 'offer' | 'charge' | 'waive' }) {
  const admin = createAdminClient()
  const { data: job } = await admin
    .from('payments')
    .select('id, business_id, customer_id, amount, scheduled_for, job_status, cancellation_fee_status, job_services(name), customers(id, full_name, name, email, phone, sms_opt_in, stripe_customer_id, stripe_payment_method, payment_method_type)')
    .eq('id', params.jobId)
    .eq('business_id', params.businessId)
    .maybeSingle()
  if (!job) return { ok: false as const, status: 404, error: 'Job not found' }
  if (job.job_status === 'cancelled') return { ok: true as const, already: true }

  const { data: settings } = await admin
    .from('service_companies')
    .select('name, company_name, timezone, cancellation_fee_enabled, cancellation_fee_type, cancellation_fee_amount, cancellation_notice_hours')
    .eq('id', params.businessId)
    .maybeSingle()
  const feeCents = cancellationFeeCents(dollarsToCents(job.amount || 0), settings || {})
  const inside = cancellationWindowOpen(job.scheduled_for, new Date(), Number(settings?.cancellation_notice_hours || 24))
  const offerFee = Boolean(settings?.cancellation_fee_enabled) && inside && feeCents > 0

  if (params.action === 'offer') {
    return { ok: true as const, offerFee, feeAmount: centsToDollars(feeCents), insideWindow: inside }
  }

  if (params.action === 'charge') {
    if (!offerFee) return { ok: false as const, status: 409, error: 'No cancellation fee is due for this visit.' }
    if (job.cancellation_fee_status === 'charged') return { ok: true as const, charged: true, feeAmount: centsToDollars(feeCents) }
    const company = await getCompanyPlan(params.businessId)
    const gate = await refreshPayoutGate(company || { id: params.businessId })
    if (!gate.ok) return { ok: false as const, status: 409, error: gate.message, code: gate.code }
    const customer = Array.isArray(job.customers) ? job.customers[0] : job.customers
    const { localPreviewEnabled } = await import('@/lib/local-preview')
    if (!localPreviewEnabled()) {
      if (!customer?.stripe_customer_id || !customer?.stripe_payment_method) {
        return { ok: false as const, status: 402, error: 'No saved card for this cancellation fee.' }
      }
      const charged = await chargeCustomerOnFile({
        customer,
        company: chargeCompanyFields(company, params.businessId),
        jobAmountCents: feeCents,
        description: `${company?.name || 'Servaia'}: cancellation fee`,
        idempotencyKey: `servaia:cancel:${job.id}`,
        metadata: { kind: 'cancellation', paymentId: job.id, businessId: params.businessId },
      })
      if (!chargeAccepted(charged.paymentIntent.status)) {
        return { ok: false as const, status: 402, error: 'The cancellation fee did not go through.' }
      }
    }
    await admin.from('payments').update({
      job_status: 'cancelled',
      cancelled_at: new Date().toISOString(),
      completed_at: new Date().toISOString(),
      cancellation_fee_amount: Number(centsToDollars(feeCents)),
      cancellation_fee_status: 'charged',
    }).eq('id', job.id)
    const service = (job.job_services || []).map((line: any) => line.name).filter(Boolean).join(', ') || 'visit'
    const date = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    const text = cancellationReceiptText(settings?.company_name || settings?.name || 'Your service provider', centsToDollars(feeCents), service, date)
    const skip = process.env.NODE_ENV !== 'production' || process.env.LOCAL_FAKE_DATA === '1'
    const { smsIsEnabled } = await import('@/lib/visit-messages')
    if (!skip && customer?.email) await sendEmail({ to: customer.email, subject: 'Cancellation fee', html: `<p>${text}</p>` })
    if (!skip && smsIsEnabled() && customer?.phone && customer?.sms_opt_in) {
      await sendSMS({ to: customer.phone, body: text, skipFooter: true })
    }
    return { ok: true as const, charged: true, feeAmount: centsToDollars(feeCents), receipt: text }
  }

  await admin.from('payments').update({
    job_status: 'cancelled',
    cancelled_at: new Date().toISOString(),
    completed_at: new Date().toISOString(),
    cancellation_fee_status: offerFee ? 'waived' : 'none',
  }).eq('id', job.id)
  return { ok: true as const, waived: true }
}
