import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sendEmail = vi.fn()
const paymentUpdates: Array<{ values: Record<string, unknown>; column: string; value: string }> = []
let existingDelivery: { id: string; status: string } | null = null

function chain(result: unknown) {
  const api: Record<string, unknown> = {}
  const next = () => api
  api.select = next
  api.eq = (column: string, value: string) => {
    api._eq = { column, value }
    return api
  }
  api.maybeSingle = async () => result
  api.update = (values: Record<string, unknown>) => {
    const updater: Record<string, unknown> = {}
    updater.eq = async (column: string, value: string) => {
      paymentUpdates.push({ values, column, value })
      return { error: null }
    }
    return updater
  }
  api.insert = async () => ({ error: null })
  return api
}

vi.mock('@/lib/notifications', () => ({
  sendEmail: (...args: unknown[]) => sendEmail(...args),
  sendSMS: vi.fn(),
}))

vi.mock('@/lib/company', () => ({
  getCompanyPlan: async () => ({
    id: 'biz_123',
    name: 'SERVAIA LIVE TEST',
    company_name: 'SERVAIA LIVE TEST',
    owner_email: 'hello@wellservedfinancial.com',
    owner_phone: '6033059189',
    timezone: 'America/New_York',
  }),
}))

vi.mock('@/lib/visit-messages', () => ({
  smsIsEnabled: () => false,
}))

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === 'customers') {
        return chain({
          data: {
            full_name: 'Rick Carvalho',
            name: null,
            email: 'Rickcarvalho1@gmail.com',
            phone: null,
            sms_opt_in: false,
            card_brand: 'visa',
            card_last4: '8707',
          },
        })
      }
      if (table === 'service_companies') {
        return chain({ data: { tips_enabled: false, name: 'SERVAIA LIVE TEST', company_name: 'SERVAIA LIVE TEST' } })
      }
      if (table === 'payments') {
        return chain({ data: { tip_amount: 0, payment_status: 'charged' } })
      }
      if (table === 'receipt_deliveries') {
        return chain({ data: existingDelivery })
      }
      return chain({ data: null })
    },
  }),
}))

describe('receipt delivery flags', () => {
  beforeEach(() => {
    sendEmail.mockReset()
    paymentUpdates.length = 0
    existingDelivery = null
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('SERVAIA_SKIP_SEND', '')
    vi.stubEnv('LOCAL_FAKE_DATA', '')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('sets email_sent after a successful receipt send and does not send a second copy', async () => {
    sendEmail.mockResolvedValue({ success: true })
    const { sendCustomerReceipt } = await import('../lib/receipts')
    await sendCustomerReceipt({
      businessId: 'biz_123',
      customerId: 'cus_123',
      paymentId: 'pay_123',
      kind: 'card',
      amount: '1.00',
      services: 'Standard clean',
      date: 'Jan 1, 2027',
    })
    expect(sendEmail).toHaveBeenCalledOnce()
    expect(sendEmail.mock.calls[0][0]).toMatchObject({
      to: 'Rickcarvalho1@gmail.com',
      fromName: 'SERVAIA LIVE TEST via Servaia',
      replyTo: 'hello@wellservedfinancial.com',
    })
    expect(paymentUpdates.some((row) => row.values.email_sent === true && row.column === 'id' && row.value === 'pay_123')).toBe(true)

    sendEmail.mockClear()
    paymentUpdates.length = 0
    existingDelivery = { id: 'del_1', status: 'sent' }
    await sendCustomerReceipt({
      businessId: 'biz_123',
      customerId: 'cus_123',
      paymentId: 'pay_123',
      kind: 'card',
      amount: '1.00',
      services: 'Standard clean',
      date: 'Jan 1, 2027',
    })
    expect(sendEmail).not.toHaveBeenCalled()
    expect(paymentUpdates.some((row) => row.values.email_sent === true)).toBe(true)
  })
})
