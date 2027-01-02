import { beforeEach, describe, expect, it, vi } from 'vitest'

const retrieve = vi.fn()
const createPaymentIntent = vi.fn()
const updateEq = vi.fn()

vi.mock('@/lib/payments', () => ({
  getStripe: () => ({
    accounts: { retrieve },
    paymentIntents: { create: createPaymentIntent },
  }),
  chargeIdempotencyKey: (kind: string, id: string) => `servaia:${kind}:${id}`,
}))

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: () => ({
    from: () => ({
      update: () => ({ eq: updateEq }),
    }),
  }),
}))

describe('refresh payout gate', () => {
  beforeEach(() => {
    retrieve.mockReset()
    createPaymentIntent.mockReset()
    updateEq.mockReset()
    updateEq.mockResolvedValue({})
  })

  it('does not call Stripe when Connect is already active', async () => {
    const { refreshPayoutGate } = await import('../lib/payouts-server')
    const gate = await refreshPayoutGate({
      id: 'biz_123',
      stripe_account_id: 'acct_123',
      stripe_connect_status: 'active',
    })
    expect(gate.ok).toBe(true)
    expect(retrieve).not.toHaveBeenCalled()
  })

  it('allows a charge when Stripe says the connected account can accept charges', async () => {
    retrieve.mockResolvedValue({ charges_enabled: true, payouts_enabled: true })
    const { refreshPayoutGate } = await import('../lib/payouts-server')
    const gate = await refreshPayoutGate({
      id: 'biz_123',
      stripe_account_id: 'acct_123',
    })
    expect(gate.ok).toBe(true)
    expect(retrieve).toHaveBeenCalledWith('acct_123')
  })

  it('logs and rethrows the original Stripe error instead of PAYOUTS_PENDING', async () => {
    const err = Object.assign(new Error('The provided key does not have the required permissions for this endpoint on account acct_123'), {
      code: 'more_permissions_required',
      type: 'StripePermissionError',
    })
    retrieve.mockRejectedValue(err)
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { refreshPayoutGate } = await import('../lib/payouts-server')
    await expect(refreshPayoutGate({
      stripe_account_id: 'acct_123',
      stripe_connect_status: 'pending',
    })).rejects.toBe(err)
    expect(spy).toHaveBeenCalledWith('Unable to refresh Stripe charge status', {
      accountId: 'acct_123',
      message: err.message,
      code: 'more_permissions_required',
      type: 'StripePermissionError',
    })
    spy.mockRestore()
  })
})

describe('chargeCustomerOnFile payout precheck', () => {
  beforeEach(() => {
    retrieve.mockReset()
    createPaymentIntent.mockReset()
    updateEq.mockReset()
    updateEq.mockResolvedValue({})
  })

  it('charges a fully enabled account even if the caller omitted Connect status', async () => {
    retrieve.mockResolvedValue({ charges_enabled: true, payouts_enabled: true })
    createPaymentIntent.mockResolvedValue({ id: 'pi_123', status: 'succeeded' })
    const { chargeCustomerOnFile } = await import('../lib/charges')
    const result = await chargeCustomerOnFile({
      customer: {
        id: 'cus_row',
        stripe_customer_id: 'cus_123',
        stripe_payment_method: 'pm_123',
        payment_method_type: 'card',
      },
      company: {
        id: 'biz_123',
        name: 'Servaia Live Test',
        stripe_account_id: 'acct_123',
      },
      jobAmountCents: 100,
      description: 'Servaia Live Test: $1 test',
      idempotencyKey: 'servaia:scheduled:job_123',
      metadata: { jobId: 'job_123' },
    })
    expect(result.paymentIntent.id).toBe('pi_123')
    expect(retrieve).toHaveBeenCalledWith('acct_123')
    expect(createPaymentIntent).toHaveBeenCalledOnce()
  })
})
