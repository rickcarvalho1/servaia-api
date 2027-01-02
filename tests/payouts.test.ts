import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { chargeCompanyFields, payoutChargeGate, payoutErrorBody, safeConnectReturnPath, stripeRefreshErrorFields } from '../lib/payouts'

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

  it('treats a stored account as pending when Connect status is dropped from the charge payload', () => {
    const gate = payoutChargeGate({ stripe_account_id: 'acct_123' })
    expect(gate.ok).toBe(false)
    if (!gate.ok) expect(gate.code).toBe('PAYOUTS_PENDING')
  })

  it('keeps Connect status when building the company object passed into a charge', () => {
    const company = chargeCompanyFields({
      id: 'biz_123',
      name: 'Servaia Live Test',
      stripe_account_id: 'acct_123',
      stripe_connect_status: 'active',
    }, 'biz_fallback')
    expect(payoutChargeGate(company).ok).toBe(true)
  })

  it('reads the original Stripe error message and code from a refresh failure', () => {
    expect(stripeRefreshErrorFields({
      message: 'The provided key does not have the required permissions for this endpoint',
      code: 'more_permissions_required',
      type: 'StripePermissionError',
    })).toEqual({
      message: 'The provided key does not have the required permissions for this endpoint',
      code: 'more_permissions_required',
      type: 'StripePermissionError',
    })
  })
})

describe('charge paths keep Connect status', () => {
  it('passes Connect status into scheduled Job Done charges', () => {
    const source = readFileSync('app/api/jobs/complete-scheduled/route.ts', 'utf8')
    expect(source).toContain('stripe_connect_status: company?.stripe_connect_status')
    expect(source).toContain("err?.code === 'PAYOUTS_NOT_CONNECTED' || err?.code === 'PAYOUTS_PENDING'")
  })

  it('does not drop Connect status on quote balance charges', () => {
    const source = readFileSync('lib/quote-payments.ts', 'utf8')
    expect(source).toContain('chargeCompanyFields(params.company, params.job.business_id)')
    expect(source).toContain('refreshPayoutGate')
  })
})
