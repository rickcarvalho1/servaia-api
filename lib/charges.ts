import type Stripe from 'stripe'
import {
  calculateAchCharge,
  calculateCardCharge,
  isAchPaymentMethod,
  type AchChargeBreakdown,
  type CardChargeBreakdown,
} from '@/lib/fees'
import { getStripe } from '@/lib/payments'

export type ChargeCustomer = {
  id: string
  stripe_customer_id?: string | null
  stripe_payment_method?: string | null
  payment_method_type?: string | null
}

export type ChargeCompany = {
  id: string
  name?: string | null
  stripe_account_id?: string | null
  stripe_connect_status?: string | null
  charges_enabled?: boolean | null
}

export type ChargeBreakdown = {
  method: 'card' | 'ach'
  jobAmountCents: number
  chargeAmountCents: number
  applicationFeeCents: number
  surchargeAmountCents: number
  businessReceivesCents: number
}

export function breakdownForCustomer(
  customer: ChargeCustomer,
  jobAmountCents: number,
): ChargeBreakdown {
  if (isAchPaymentMethod(customer.payment_method_type)) {
    const ach: AchChargeBreakdown = calculateAchCharge(jobAmountCents)
    return {
      method: 'ach',
      jobAmountCents: ach.jobAmountCents,
      chargeAmountCents: ach.chargeAmountCents,
      applicationFeeCents: ach.applicationFeeCents,
      surchargeAmountCents: 0,
      businessReceivesCents: ach.businessReceivesCents,
    }
  }

  const card: CardChargeBreakdown = calculateCardCharge({
    jobAmountCents,
    surchargeEnabled: false,
  })
  return {
    method: 'card',
    jobAmountCents: card.jobAmountCents,
    chargeAmountCents: card.chargeAmountCents,
    applicationFeeCents: card.applicationFeeCents,
    surchargeAmountCents: card.surchargeAmountCents,
    businessReceivesCents: card.businessReceivesCents,
  }
}

export function chargeAccepted(status: Stripe.PaymentIntent.Status | string): boolean {
  return status === 'succeeded' || status === 'processing'
}

export async function chargeCustomerOnFile(params: {
  customer: ChargeCustomer
  company: ChargeCompany
  jobAmountCents: number
  description: string
  idempotencyKey: string
  metadata: Record<string, string>
}): Promise<{ paymentIntent: Stripe.PaymentIntent; breakdown: ChargeBreakdown }> {
  if (!params.customer.stripe_customer_id || !params.customer.stripe_payment_method) {
    throw new Error('Customer has no payment method on file')
  }
  const { PayoutsNotReadyError } = await import('@/lib/payouts')
  const { refreshPayoutGate } = await import('@/lib/payouts-server')
  const gate = await refreshPayoutGate(params.company)
  if (!gate.ok) throw new PayoutsNotReadyError(gate)
  const stripeAccountId = params.company.stripe_account_id
  if (!stripeAccountId) throw new PayoutsNotReadyError({ ok: false, code: 'PAYOUTS_NOT_CONNECTED', message: 'Connect your bank to get paid' })
  if (params.jobAmountCents <= 0) {
    throw new Error('Total must be greater than $0')
  }

  const breakdown = breakdownForCustomer(params.customer, params.jobAmountCents)
  if (breakdown.method === 'ach' && breakdown.chargeAmountCents < 50) {
    throw new Error('ACH payments must be at least $0.50')
  }

  const paymentIntent = await getStripe().paymentIntents.create(
    {
      amount: breakdown.chargeAmountCents,
      currency: 'usd',
      customer: params.customer.stripe_customer_id,
      payment_method: params.customer.stripe_payment_method,
      confirm: true,
      off_session: true,
      description: params.description,
      transfer_data: { destination: stripeAccountId },
      application_fee_amount: breakdown.applicationFeeCents,
      metadata: {
        ...params.metadata,
        platform: 'servaia',
        paymentMethodType: breakdown.method,
        jobAmountCents: String(breakdown.jobAmountCents),
        surchargeAmountCents: String(breakdown.surchargeAmountCents),
      },
    },
    { idempotencyKey: params.idempotencyKey },
  )

  return { paymentIntent, breakdown }
}
