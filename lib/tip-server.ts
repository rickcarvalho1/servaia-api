import { createAdminClient } from '@/lib/supabase/server'
import { chargeAccepted, chargeCustomerOnFile } from '@/lib/charges'
import { centsToDollars, dollarsToCents } from '@/lib/fees'
import { getCompanyPlan } from '@/lib/company'
import { chargeCompanyFields } from '@/lib/payouts'
import { refreshPayoutGate } from '@/lib/payouts-server'
import { readTipToken, signTipToken, standingTipCents, tipAmountCents, tipCrewName, TIP_TOKEN_TTL_MS } from '@/lib/tips'
import { sendCustomerReceipt } from '@/lib/receipts'

export async function tipLinkForPayment(paymentId: string) {
  const admin = createAdminClient()
  const expiresAtMs = Date.now() + TIP_TOKEN_TTL_MS
  const token = signTipToken(paymentId, expiresAtMs)
  const { data: payment } = await admin.from('payments').select('id, business_id').eq('id', paymentId).maybeSingle()
  if (!payment) return null
  await admin.from('tip_tokens').insert({
    token,
    business_id: payment.business_id,
    payment_id: paymentId,
    expires_at: new Date(expiresAtMs).toISOString(),
  })
  const base = process.env.NEXT_PUBLIC_APP_URL || ''
  return `${base}/tip/${token}`
}

export async function loadTipPage(token: string) {
  const parsed = readTipToken(token)
  if (!parsed.ok) return parsed
  const admin = createAdminClient()
  const { data: payment } = await admin
    .from('payments')
    .select('id, business_id, customer_id, amount, payment_status, tip_amount, crew_member, assigned_to, job_services(name), customers(full_name, name, stripe_customer_id, stripe_payment_method, card_status)')
    .eq('id', parsed.paymentId)
    .maybeSingle()
  if (!payment) return { ok: false as const, error: 'invalid' as const }
  const company = await getCompanyPlan(payment.business_id)
  const { data: settings } = await admin.from('service_companies').select('tips_enabled, tip_percents, name, company_name, logo_url').eq('id', payment.business_id).maybeSingle()
  const customer = Array.isArray(payment.customers) ? payment.customers[0] : payment.customers
  return {
    ok: true as const,
    payment,
    customer,
    businessName: settings?.company_name || settings?.name || company?.name || 'Your service provider',
    logoUrl: settings?.logo_url || null,
    tipsEnabled: settings?.tips_enabled !== false,
    percents: settings?.tip_percents || [15, 20, 25],
    alreadyTipped: Number(payment.tip_amount || 0) > 0,
    jobAmountCents: dollarsToCents(payment.amount || 0),
  }
}

export async function chargeJobTip(params: {
  paymentId: string
  tipCents: number
  source: 'receipt' | 'standing' | 'qr'
}) {
  if (params.tipCents <= 0) return { ok: false as const, status: 400, error: 'Choose a tip amount.' }
  const admin = createAdminClient()
  const { data: existing } = await admin.from('job_tips').select('id, amount_cents, status').eq('payment_id', params.paymentId).maybeSingle()
  if (existing?.status === 'charged') {
    return { ok: true as const, alreadyTipped: true, amountCents: existing.amount_cents }
  }

  const { data: payment } = await admin
    .from('payments')
    .select('id, business_id, customer_id, amount, payment_status, crew_member, assigned_to, customers(id, stripe_customer_id, stripe_payment_method, payment_method_type, card_status)')
    .eq('id', params.paymentId)
    .maybeSingle()
  if (!payment) return { ok: false as const, status: 404, error: 'Job not found' }
  if (!['charged', 'succeeded', 'paid'].includes(String(payment.payment_status || ''))) {
    return { ok: false as const, status: 409, error: 'A tip can be added after the visit is paid.' }
  }
  const company = await getCompanyPlan(payment.business_id)
  const { data: settings } = await admin.from('service_companies').select('tips_enabled').eq('id', payment.business_id).maybeSingle()
  if (settings?.tips_enabled === false) return { ok: false as const, status: 409, error: 'Tips are turned off.' }
  const gate = await refreshPayoutGate(company || { id: payment.business_id })
  if (!gate.ok) return { ok: false as const, status: 409, error: gate.message, code: gate.code }

  const customer = Array.isArray(payment.customers) ? payment.customers[0] : payment.customers
  const crew = tipCrewName(payment)
  const { localPreviewEnabled } = await import('@/lib/local-preview')
  let intentId = `tip_preview_${params.paymentId}`
  if (!localPreviewEnabled()) {
    if (!customer?.stripe_customer_id || !customer?.stripe_payment_method) {
      return { ok: false as const, status: 402, error: 'No saved card for this tip.' }
    }
    try {
      const charged = await chargeCustomerOnFile({
        customer,
        company: chargeCompanyFields(company, payment.business_id),
        jobAmountCents: params.tipCents,
        description: `${company?.name || 'Servaia'}: tip`,
        idempotencyKey: `servaia:tip:${params.paymentId}`,
        metadata: { kind: 'tip', paymentId: params.paymentId, businessId: payment.business_id, source: params.source },
      })
      if (!chargeAccepted(charged.paymentIntent.status)) {
        return { ok: false as const, status: 402, error: 'The tip did not go through.' }
      }
      intentId = charged.paymentIntent.id
    } catch (err: any) {
      const { data: raced } = await admin.from('job_tips').select('id, amount_cents').eq('payment_id', params.paymentId).maybeSingle()
      if (raced) return { ok: true as const, alreadyTipped: true, amountCents: raced.amount_cents }
      return { ok: false as const, status: 402, error: err.message || 'The tip did not go through.' }
    }
  }

  const { error } = await admin.from('job_tips').insert({
    business_id: payment.business_id,
    payment_id: payment.id,
    customer_id: payment.customer_id,
    amount_cents: params.tipCents,
    crew_member: crew,
    stripe_payment_intent_id: intentId,
    status: 'charged',
  })
  if (error) {
    const { data: raced } = await admin.from('job_tips').select('amount_cents').eq('payment_id', params.paymentId).maybeSingle()
    if (raced) return { ok: true as const, alreadyTipped: true, amountCents: raced.amount_cents }
    return { ok: false as const, status: 500, error: 'Could not save the tip.' }
  }
  await admin.from('payments').update({
    tip_amount: Number(centsToDollars(params.tipCents)),
    tip_crew_member: crew,
  }).eq('id', payment.id)

  try {
    await sendCustomerReceipt({
      businessId: payment.business_id,
      customerId: payment.customer_id,
      paymentId: `${payment.id}-tip`,
      kind: 'card',
      amount: centsToDollars(params.tipCents),
      services: 'Tip',
      date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    })
  } catch {}

  return { ok: true as const, alreadyTipped: false, amountCents: params.tipCents }
}

export async function applyStandingOrPendingTip(paymentId: string) {
  const admin = createAdminClient()
  const { data: payment } = await admin
    .from('payments')
    .select('id, amount, pending_tip_cents, customer_id, customers(standing_tip_percent, standing_tip_cents)')
    .eq('id', paymentId)
    .maybeSingle()
  if (!payment) return
  const customer = Array.isArray(payment.customers) ? payment.customers[0] : payment.customers
  const pending = Number(payment.pending_tip_cents || 0)
  const standing = standingTipCents(dollarsToCents(payment.amount || 0), customer || {})
  const tipCents = pending > 0 ? pending : standing
  if (tipCents > 0) await chargeJobTip({ paymentId, tipCents, source: pending > 0 ? 'qr' : 'standing' })
}

export function receiptTipCents(jobAmount: number, percent: number) {
  return tipAmountCents(dollarsToCents(jobAmount), { percent })
}
