import Stripe from 'stripe'
import { createAdminClient } from '@/lib/supabase/server'
import { calculateCardCharge, centsToDollars, sumServiceCents } from '@/lib/fees'

export function getStripe() {
  return new Stripe(process.env.STRIPE_SECRET_KEY!, {
    apiVersion: '2026-04-22.dahlia',
  })
}

export function chargeIdempotencyKey(kind: 'complete' | 'scheduled' | 'refund', id: string) {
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
}) {
  const admin = createAdminClient()
  const amount = parseFloat(centsToDollars(params.chargeAmountCents))
  const surchargeAmount = params.surchargeAmountCents / 100
  const completedAt = new Date().toISOString()

  const payload = {
    business_id: params.businessId,
    customer_id: params.customerId,
    stripe_charge_id: params.paymentIntentId,
    amount,
    surcharge_amount: surchargeAmount,
    payment_status: 'charged',
    job_status: 'completed',
    crew_member: params.crewMember || null,
    notes: params.notes || null,
    completed_at: completedAt,
  }

  if (params.existingJobId) {
    const { data, error } = await admin
      .from('payments')
      .update(payload)
      .eq('id', params.existingJobId)
      .select()
      .single()
    if (!error && data) return { job: data, error: null }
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
    surchargeEnabled: !!company.surcharge_enabled,
    surchargePercentage: company.surcharge_percentage,
  })
}
