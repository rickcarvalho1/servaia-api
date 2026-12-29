/**
 * Single source of truth for Servaia card and ACH pricing.
 *
 * Advertised card model:
 * - Free plan $0/month; Pro $99/month
 * - Card processing is 3.5% + $0.30
 * - Servaia keeps that amount as the Connect application fee so that after
 *   Stripe's 2.9% + $0.30 the platform nets about 0.6%
 *
 * ACH (proposed, confirm with Rick before launch):
 * - Stripe ACH Direct Debit is 0.8% capped at $5.00 (checked Dec 29, 2026)
 * - Connect still charges 0.25% + $0.25 per payout
 * - A flat 1% loses money on typical jobs after payout fees, so the
 *   proposed business-facing ACH fee is 1% + $0.80
 *
 * Card surcharge is disabled for relaunch. Visa/Mastercard caps, debit/prepaid
 * bans, and state rules are not enforced yet, so the business absorbs
 * 3.5% + $0.30 and the customer is charged the job total only.
 */

/** When false, no customer surcharge is added, regardless of stored settings. */
export const SURCHARGE_AVAILABLE = false

export const FEE_CONFIG = {
  /** Percent of the charged amount collected as the platform application fee. */
  processingPercent: 3.5,
  /** Fixed cents collected as the platform application fee. */
  processingFixedCents: 30,
  /** Stripe US card processing percent, paid by the platform on destination charges. */
  stripePercent: 2.9,
  /** Stripe US card processing fixed cents. */
  stripeFixedCents: 30,
  /** Target platform net after Stripe fees. */
  platformNetPercent: 0.6,
  /** Unused while SURCHARGE_AVAILABLE is false. Kept for a later compliant rollout. */
  defaultSurchargePercent: 3.5,
  /**
   * Proposed ACH application fee. Rick asked for roughly 1% to the business.
   * 1% + $0.80 stays net-positive after Stripe ACH (0.8%, $5 cap) and Connect
   * payout fees on typical job sizes. Confirm before launch.
   */
  achPercent: 1,
  achFixedCents: 80,
  /** Stripe ACH Direct Debit percent, standard settlement. */
  stripeAchPercent: 0.8,
  /** Stripe ACH Direct Debit cap in cents. */
  stripeAchCapCents: 500,
  /** Connect payout percent of the connected-account transfer. */
  connectPayoutPercent: 0.25,
  /** Connect payout fixed cents. */
  connectPayoutFixedCents: 25,
} as const

export type CardChargeInput = {
  jobAmountCents: number
  surchargeEnabled: boolean
  surchargePercentage?: number | string | null
}

export type CardChargeBreakdown = {
  jobAmountCents: number
  surchargeAmountCents: number
  chargeAmountCents: number
  applicationFeeCents: number
  businessReceivesCents: number
  estimatedStripeFeeCents: number
  estimatedPlatformNetCents: number
}

export function dollarsToCents(amount: number | string): number {
  const value = typeof amount === 'string' ? parseFloat(amount) : amount
  if (!Number.isFinite(value)) return 0
  return Math.round(value * 100)
}

export function centsToDollars(cents: number): string {
  return (cents / 100).toFixed(2)
}

export function parseSurchargePercentage(value: number | string | null | undefined): number {
  const parsed = typeof value === 'string' ? parseFloat(value) : Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) return 0
  return parsed
}

/** Optional customer surcharge. Always 0 while SURCHARGE_AVAILABLE is false. */
export function calculateSurchargeCents(
  jobAmountCents: number,
  surchargeEnabled: boolean,
  surchargePercentage?: number | string | null,
): number {
  if (!SURCHARGE_AVAILABLE || !surchargeEnabled || jobAmountCents <= 0) return 0
  const pct = parseSurchargePercentage(
    surchargePercentage ?? FEE_CONFIG.defaultSurchargePercent,
  )
  return Math.round(jobAmountCents * (pct / 100))
}

/**
 * Application fee retained by Servaia on a destination charge.
 * Always 3.5% + $0.30 of the amount charged, capped so Stripe still has
 * at least 1 cent to transfer when the charge is large enough.
 */
export function calculateApplicationFeeCents(chargeAmountCents: number): number {
  if (chargeAmountCents <= 0) return 0
  const fee =
    Math.round(chargeAmountCents * (FEE_CONFIG.processingPercent / 100)) +
    FEE_CONFIG.processingFixedCents
  if (fee >= chargeAmountCents) {
    return Math.max(0, chargeAmountCents - 1)
  }
  return fee
}

export function estimateStripeFeeCents(chargeAmountCents: number): number {
  if (chargeAmountCents <= 0) return 0
  return (
    Math.round(chargeAmountCents * (FEE_CONFIG.stripePercent / 100)) +
    FEE_CONFIG.stripeFixedCents
  )
}

export function calculateCardCharge(input: CardChargeInput): CardChargeBreakdown {
  const jobAmountCents = Math.max(0, Math.round(input.jobAmountCents))
  const surchargeAmountCents = calculateSurchargeCents(
    jobAmountCents,
    input.surchargeEnabled,
    input.surchargePercentage,
  )
  const chargeAmountCents = jobAmountCents + surchargeAmountCents
  const applicationFeeCents = calculateApplicationFeeCents(chargeAmountCents)
  const estimatedStripeFeeCents = estimateStripeFeeCents(chargeAmountCents)
  return {
    jobAmountCents,
    surchargeAmountCents,
    chargeAmountCents,
    applicationFeeCents,
    businessReceivesCents: chargeAmountCents - applicationFeeCents,
    estimatedStripeFeeCents,
    estimatedPlatformNetCents: applicationFeeCents - estimatedStripeFeeCents,
  }
}

export function sumServiceCents(
  services: Array<{ price?: number | string; price_charged?: number | string }>,
): number {
  return services.reduce((sum, service) => {
    const raw = service.price_charged ?? service.price ?? 0
    return sum + dollarsToCents(raw)
  }, 0)
}

export function calculateAchApplicationFeeCents(chargeAmountCents: number): number {
  if (chargeAmountCents <= 0) return 0
  const fee =
    Math.round(chargeAmountCents * (FEE_CONFIG.achPercent / 100)) +
    FEE_CONFIG.achFixedCents
  if (fee >= chargeAmountCents) {
    return Math.max(0, chargeAmountCents - 1)
  }
  return fee
}

export function estimateStripeAchFeeCents(chargeAmountCents: number): number {
  if (chargeAmountCents <= 0) return 0
  const uncapped = Math.round(chargeAmountCents * (FEE_CONFIG.stripeAchPercent / 100))
  return Math.min(uncapped, FEE_CONFIG.stripeAchCapCents)
}

export function estimateConnectPayoutFeeCents(businessReceivesCents: number): number {
  if (businessReceivesCents <= 0) return 0
  return (
    Math.round(businessReceivesCents * (FEE_CONFIG.connectPayoutPercent / 100)) +
    FEE_CONFIG.connectPayoutFixedCents
  )
}

export type AchChargeBreakdown = {
  jobAmountCents: number
  chargeAmountCents: number
  applicationFeeCents: number
  businessReceivesCents: number
  estimatedStripeFeeCents: number
  estimatedPayoutFeeCents: number
  estimatedPlatformNetCents: number
}

export function calculateAchCharge(jobAmountCents: number): AchChargeBreakdown {
  const amount = Math.max(0, Math.round(jobAmountCents))
  const applicationFeeCents = calculateAchApplicationFeeCents(amount)
  const businessReceivesCents = amount - applicationFeeCents
  const estimatedStripeFeeCents = estimateStripeAchFeeCents(amount)
  const estimatedPayoutFeeCents = estimateConnectPayoutFeeCents(businessReceivesCents)
  return {
    jobAmountCents: amount,
    chargeAmountCents: amount,
    applicationFeeCents,
    businessReceivesCents,
    estimatedStripeFeeCents,
    estimatedPayoutFeeCents,
    estimatedPlatformNetCents:
      applicationFeeCents - estimatedStripeFeeCents - estimatedPayoutFeeCents,
  }
}

export function isAchPaymentMethod(type?: string | null): boolean {
  return type === 'us_bank_account' || type === 'ach'
}
