import { describe, expect, it } from 'vitest'
import { payoutChargeGate, payoutErrorBody, safeConnectReturnPath } from '../lib/payouts'

describe('payout charge gate', () => {
  it('blocks a charge when no Stripe account exists', () => {
    const gate = payoutChargeGate({ stripe_account_id: null, stripe_connect_status: 'pending' })
    expect(gate.ok).toBe(false)
    if (!gate.ok) {
      expect(gate.code).toBe('PAYOUTS_NOT_CONNECTED')
      expect(payoutErrorBody(gate)).toEqual({ error: 'Connect your bank to get paid', code: 'PAYOUTS_NOT_CONNECTED' })
    }
  })

  it('does not treat a stored account id as ready while Stripe is still verifying', () => {
    const gate = payoutChargeGate({ stripe_account_id: 'acct_123', stripe_connect_status: 'pending' })
    expect(gate.ok).toBe(false)
    if (!gate.ok) expect(gate.code).toBe('PAYOUTS_PENDING')
  })

  it('allows a charge when Connect is active or Stripe says charges are enabled', () => {
    expect(payoutChargeGate({ stripe_account_id: 'acct_123', stripe_connect_status: 'active' }).ok).toBe(true)
    expect(payoutChargeGate({ stripe_account_id: 'acct_123', stripe_connect_status: 'pending', charges_enabled: true }).ok).toBe(true)
  })

  it('only returns to an in-app path after Connect', () => {
    expect(safeConnectReturnPath('/dashboard/jobs/new')).toBe('/dashboard/jobs/new')
    expect(safeConnectReturnPath('https://evil.example/dashboard')).toBeNull()
  })
})
