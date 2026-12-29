import type Stripe from 'stripe'

/**
 * Express account payload for Stripe-hosted onboarding.
 * business_type is omitted so the owner can choose individual or company
 * during onboarding. Stripe docs list business_type as optional at create
 * time; once an Account Link is created it cannot be changed by the platform
 * for Express accounts.
 */
export function buildExpressAccountCreateParams(input: {
  email?: string | null
  businessId: string
  businessName?: string | null
}): Stripe.AccountCreateParams {
  return {
    type: 'express',
    country: 'US',
    email: input.email || undefined,
    capabilities: {
      card_payments: { requested: true },
      transfers: { requested: true },
      us_bank_account_ach_payments: { requested: true },
    },
    metadata: {
      business_id: input.businessId,
      business_name: input.businessName || '',
    },
  }
}

export function connectStatusFromAccount(account: {
  charges_enabled?: boolean | null
  payouts_enabled?: boolean | null
  requirements?: {
    disabled_reason?: string | null
    currently_due?: string[] | null
  } | null
}): 'active' | 'restricted' | 'pending' {
  if (account.charges_enabled && account.payouts_enabled) return 'active'
  if (
    account.requirements?.disabled_reason ||
    (account.requirements?.currently_due?.length ?? 0) > 0
  ) {
    return 'restricted'
  }
  return 'pending'
}

export function connectedAccountIdForUpdate(accountId: string | null | undefined): string | null {
  const id = typeof accountId === 'string' ? accountId.trim() : ''
  return id.startsWith('acct_') ? id : null
}
