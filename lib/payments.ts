import Stripe from 'stripe'
import { createAdminClient } from '@/lib/supabase/server'
import { calculateCardCharge, centsToDollars, sumServiceCents } from '@/lib/fees'

export function getStripe() {
  return new Stripe(process.env.STRIPE_SECRET_KEY!, {
    apiVersion: '2026-04-22.dahlia',
  })
}

export function chargeIdempotencyKey(
  kind: 'complete' | 'scheduled' | 'refund' | 'recurring' | 'invoice' | 'retry' | 'quote-deposit' | 'quote-balance',
  id: string,
) {
  return `servaia:${kind}:${id}`
}

type ServiceLine = {
  serviceId?: string | null
  name: string
  price?: number | string
  price_charged?: number | string
  isCustom?: boolean
}

export async function persistPaymentRecord(params: {
  existingJobId?: string | null
  businessId: string
  customerId: string
  paymentIntentId: string
  chargeAmountCents: number
  surchargeAmountCents: number
  crewMember?: string | null
  notes?: string | null
  services?: ServiceLine[]
  paymentStatus?: string
  paymentMethodType?: string | null
  source?: string | null
  sourceId?: string | null
}) {
  const admin = createAdminClient()
  const amount = parseFloat(centsToDollars(params.chargeAmountCents))
  const surchargeAmount = params.surchargeAmountCents / 100
  const completedAt = new Date().toISOString()

  const payload = {
    business_id: params.businessId,
    customer_id: params.customerId,
    stripe_charge_id: params.paymentIntentId,
    stripe_payment_intent_id: params.paymentIntentId,
    amount,
    surcharge_amount: surchargeAmount,
    payment_status: params.paymentStatus || 'charged',
    job_status: 'completed',
    payment_method_type: params.paymentMethodType || null,
    source: params.source || null,
    source_id: params.sourceId || null,
    crew_member: params.crewMember || null,
    notes: params.notes || null,
    completed_at: completedAt,
  }
  const legacyPayload = {
    business_id: payload.business_id,
    customer_id: payload.customer_id,
    stripe_charge_id: payload.stripe_charge_id,
    amount: payload.amount,
    surcharge_amount: payload.surcharge_amount,
    payment_status: payload.payment_status === 'processing' ? 'charged' : payload.payment_status,
    job_status: payload.job_status,
    crew_member: payload.crew_member,
    notes: payload.notes,
    completed_at: payload.completed_at,
  }

  if (params.existingJobId) {
    const { data, error } = await admin
      .from('payments')
      .update(payload)
      .eq('id', params.existingJobId)
      .select()
      .single()
    if (!error && data) return { job: data, error: null }
    const retry = await admin
      .from('payments')
      .update(legacyPayload)
      .eq('id', params.existingJobId)
      .select()
      .single()
    if (!retry.error && retry.data) return { job: retry.data, error: null }
    return { job: null, error: error?.message || 'Failed to update payment record' }
  }

  const { data: existing } = await admin
    .from('payments')
    .select('*')
    .eq('stripe_charge_id', params.paymentIntentId)
    .maybeSingle()
  if (existing) return { job: existing, error: null }

  const { data, error } = await admin
    .from('payments')
    .insert({
      ...payload,
      sms_sent: false,
      email_sent: false,
    })
    .select()
    .single()

  if (error || !data) {
    const fallback = await admin
      .from('payments')
      .insert({
        ...legacyPayload,
        sms_sent: false,
        email_sent: false,
      })
      .select()
      .single()
    if (!fallback.error && fallback.data) {
      if (params.services?.length) {
        await admin.from('job_services').insert(
          params.services.map((service) => ({
            job_id: fallback.data.id,
            service_id: service.serviceId || null,
            name: service.name,
            price_charged: parseFloat(String(service.price_charged ?? service.price ?? 0)),
            is_custom: service.isCustom || false,
          })),
        )
      }
      return { job: fallback.data, error: null }
    }
    const { data: raced } = await admin
      .from('payments')
      .select('*')
      .eq('stripe_charge_id', params.paymentIntentId)
      .maybeSingle()
    if (raced) return { job: raced, error: null }
    return { job: null, error: error?.message || 'Failed to save payment record' }
  }

  if (params.services?.length) {
    await admin.from('job_services').insert(
      params.services.map((service) => ({
        job_id: data.id,
        service_id: service.serviceId || null,
        name: service.name,
        price_charged: parseFloat(String(service.price_charged ?? service.price ?? 0)),
        is_custom: service.isCustom || false,
      })),
    )
  }

  return { job: data, error: null }
}

export async function persistPaymentRecordWithRetry(
  params: Parameters<typeof persistPaymentRecord>[0],
  attempts = 3,
) {
  let lastError: string | null = null
  for (let i = 0; i < attempts; i++) {
    const result = await persistPaymentRecord(params)
    if (result.job) return result
    lastError = result.error
  }
  return { job: null, error: lastError }
}

export function cardChargeFromCompany(
  services: ServiceLine[],
  company: { surcharge_enabled?: boolean | null; surcharge_percentage?: number | string | null },
) {
  const jobAmountCents = sumServiceCents(services)
  return calculateCardCharge({
    jobAmountCents,
    surchargeEnabled: false,
    surchargePercentage: company.surcharge_percentage,
  })
}
