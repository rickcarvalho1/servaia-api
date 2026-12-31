import { describe, expect, it } from 'vitest'
import {
  buildExpressAccountCreateParams,
  connectStatusFromAccount,
  connectedAccountIdForUpdate,
} from '../lib/stripe-connect'

describe('Connect Express account creation', () => {
  it('does not hardcode business_type so onboarding can collect individual or company', () => {
    const params = buildExpressAccountCreateParams({
      email: 'owner@example.com',
      businessId: 'biz-1',
      businessName: 'Owner Lawn Care',
    })

    expect(params.type).toBe('express')
    expect(params).not.toHaveProperty('business_type')
    expect(params.capabilities?.card_payments?.requested).toBe(true)
    expect((params.metadata as { business_id?: string } | undefined)?.business_id).toBe('biz-1')
  })
})

describe('connected account updates', () => {
  it('accepts only a stored Connect account id', () => {
    expect(connectedAccountIdForUpdate('acct_123')).toBe('acct_123')
    expect(connectedAccountIdForUpdate('')).toBeNull()
    expect(connectedAccountIdForUpdate('cus_123')).toBeNull()
  })

  it('maps account status without assuming a company business type', () => {
    expect(connectStatusFromAccount({ charges_enabled: true, payouts_enabled: true })).toBe('active')
    expect(connectStatusFromAccount({
      charges_enabled: false,
      payouts_enabled: false,
      requirements: { currently_due: ['business_type'] },
    })).toBe('restricted')
  })
})
