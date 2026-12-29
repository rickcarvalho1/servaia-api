/**
 * Single source of truth for Servaia card pricing.
 *
 * Advertised model:
 * - $0/month to the business
 * - Card processing is 3.5% + $0.30
 * - Servaia keeps that amount as the Connect application fee so that after
 *   Stripe's 2.9% + $0.30 the platform nets about 0.6%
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
