/**
 * Servaia plan gating.
 *
 * Free: current product, capped at 10 customers.
 * Pro: $99/month. Recurring billing, batch invoicing, retries, review
 * requests, and ACH collection require an active Pro subscription.
 *
 * Signup currently stores subscription_status='active' for every business,
 * so Pro access is based on `plan` plus Stripe subscription status.
 */

export const FREE_CUSTOMER_LIMIT = 10
export const PRO_PRICE_CENTS = 9900
export const PRO_PRICE_DOLLARS = 99

export type PlanCompany = {
  plan?: string | null
  subscription_status?: string | null
  pro_current_period_end?: string | null
  stripe_subscription_id?: string | null
}

const ACTIVE_PRO_STATUSES = new Set(['active', 'trialing', 'past_due'])

export function paidPeriodStillOpen(
  periodEnd: string | null | undefined,
  now = new Date(),
): boolean {
  if (!periodEnd) return false
  const end = new Date(periodEnd)
  return !Number.isNaN(end.getTime()) && end.getTime() > now.getTime()
}

export function planFromSubscriptionStatus(
  status: string | null | undefined,
  periodEnd?: string | null,
  now = new Date(),
): 'pro' | 'free' {
  const normalized = (status || '').toLowerCase()
  if (ACTIVE_PRO_STATUSES.has(normalized)) return 'pro'
  if (
    (normalized === 'canceled' || normalized === 'cancelled' || normalized === 'unpaid') &&
    paidPeriodStillOpen(periodEnd, now)
  ) {
    return 'pro'
  }
  return 'free'
}

export function isProActive(company: PlanCompany | null | undefined, now = new Date()): boolean {
  if (!company || company.plan !== 'pro') return false

  const status = (company.subscription_status || '').toLowerCase()
  if (ACTIVE_PRO_STATUSES.has(status)) return true

  if (company.pro_current_period_end) {
    const periodEnd = new Date(company.pro_current_period_end)
    if (!Number.isNaN(periodEnd.getTime()) && periodEnd.getTime() > now.getTime()) {
      return status === 'canceled' || status === 'cancelled' || status === 'unpaid'
    }
  }

  return false
}

export function customerLimitForPlan(company: PlanCompany | null | undefined): number | null {
  return isProActive(company) ? null : FREE_CUSTOMER_LIMIT
}

export function canAddCustomers(
  company: PlanCompany | null | undefined,
  currentCount: number,
  adding = 1,
): boolean {
  const limit = customerLimitForPlan(company)
  if (limit == null) return true
  return currentCount + adding <= limit
}

export function remainingCustomerSlots(
  company: PlanCompany | null | undefined,
  currentCount: number,
): number | null {
  const limit = customerLimitForPlan(company)
  if (limit == null) return null
  return Math.max(0, limit - currentCount)
}

export function customerCapMessage(currentCount: number): string {
  if (currentCount > FREE_CUSTOMER_LIMIT) {
    return `The Free plan includes ${FREE_CUSTOMER_LIMIT} customers. You can keep your current customers, but upgrade to Servaia Pro to add more.`
  }
  return `The Free plan includes ${FREE_CUSTOMER_LIMIT} customers. Upgrade to Servaia Pro to add more.`
}

export function requireProMessage(feature: string): string {
  return `${feature} is included with Servaia Pro ($99/month). Upgrade to use it.`
}
