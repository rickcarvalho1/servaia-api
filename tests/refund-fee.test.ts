import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { feeForPayment, buildReports } from '../lib/reports'
import { ownerDailySummary, receiptEmailHtml } from '../lib/receipt-copy'
import { calculateApplicationFeeCents } from '../lib/fees'
import { buildOverviewMetrics, type AdminCompany, type AdminPayment } from '../lib/admin-metrics'
import { buildQuickBooksExport } from '../lib/quickbooks'

describe('refunds keep the processing fee', () => {
  it('sets owner refunds to keep the application fee and reverse the transfer', () => {
    const jobRefund = readFileSync('app/api/jobs/refund/route.ts', 'utf8')
    const quoteRefund = readFileSync('lib/quote-payments.ts', 'utf8')
    const refundCalls = [...jobRefund.matchAll(/refunds\.create\(/g), ...quoteRefund.matchAll(/refunds\.create\(/g)]
    expect(refundCalls.length).toBe(2)
    expect(jobRefund).toContain('refund_application_fee: false')
    expect(jobRefund).toContain('reverse_transfer: true')
    expect(jobRefund).not.toContain('refund_application_fee: true')
    expect(quoteRefund).toContain('refund_application_fee: false')
    expect(quoteRefund).toContain('reverse_transfer: true')
    expect(quoteRefund).not.toContain('refund_application_fee: true')
  })

  it('keeps the original processing fee after a full refund', () => {
    const fee = feeForPayment({
      id: 'refund',
      amount: 20,
      amount_received: 20,
      amount_refunded: 20,
      payment_status: 'refunded',
      customers: { payment_method: 'card' },
    })
    expect(fee.cents).toBe(calculateApplicationFeeCents(2000))
  })

  it('keeps the original processing fee after a partial refund', () => {
    const fee = feeForPayment({
      id: 'partial',
      amount: 100,
      amount_received: 100,
      amount_refunded: 25,
      payment_status: 'charged',
      customers: { payment_method: 'card' },
    })
    expect(fee.cents).toBe(calculateApplicationFeeCents(10000))
  })

  it('counts the kept fee in reports after a refund', () => {
    const report = buildReports({
      customers: [],
      invoices: [],
      timeZone: 'America/New_York',
      start: '2026-12-01',
      end: '2026-12-31',
      previousStart: '2026-11-01',
      previousEnd: '2026-11-30',
      payments: [
        { id: 'refund', amount: 20, amount_received: 20, amount_refunded: 20, payment_status: 'refunded', completed_at: '2026-12-10T16:00:00.000Z', refunded_at: '2026-12-10T18:00:00.000Z', customers: { payment_method: 'card' } },
      ],
    })
    expect(report.sales.processingFees).toBe(calculateApplicationFeeCents(2000) / 100)
  })

  it('keeps refunded fees in the admin estimate and QuickBooks export', () => {
    const company: AdminCompany = {
      id: 'biz-pro',
      company_name: 'Pro Lawn',
      plan: 'pro',
      subscription_status: 'active',
      created_at: '2026-12-01T00:00:00.000Z',
    }
    const payment: AdminPayment = {
      id: 'p-refund',
      business_id: 'biz-pro',
      amount: 80,
      payment_status: 'refunded',
      payment_method_type: 'card',
      completed_at: '2026-12-12T00:00:00.000Z',
    }
    const overview = buildOverviewMetrics({
      companies: [company],
      payments: [payment],
      deposits: [],
      now: new Date('2026-12-29T15:00:00.000Z'),
    })
    expect(overview.volumeThisMonthCents).toBe(0)
    expect(overview.feesCollectedThisMonthCents).toBe(calculateApplicationFeeCents(8000))

    const exported = buildQuickBooksExport({
      payments: [
        { id: 'refund-job', amount: 20, amount_received: 20, amount_refunded: 20, payment_status: 'refunded', completed_at: '2026-12-10T16:00:00.000Z', refunded_at: '2026-12-10T18:00:00.000Z', customers: { full_name: 'Joe', payment_method: 'card' }, job_services: [{ name: 'Mow', price_charged: 20 }] },
      ],
      customers: [{ id: 'joe', full_name: 'Joe' }],
      services: [{ name: 'Mow', default_price: 20 }],
      timeZone: 'America/New_York',
      start: '2026-12-01',
      end: '2026-12-31',
    })
    const journals = exported.files.find((file) => file.kind === 'journals')?.csv || ''
    expect(journals).toContain('Fee ')
    expect(journals).not.toContain('Fee returned')
    expect(journals).not.toContain('FEEBACK')
  })

  it('tells the owner the fee stays, without listing a rate', () => {
    const terms = readFileSync('app/terms/page.tsx', 'utf8')
    const refundButton = readFileSync('app/(dashboard)/dashboard/jobs/[id]/RefundButton.tsx', 'utf8')
    const quotePage = readFileSync('app/(dashboard)/dashboard/quotes/[id]/page.tsx', 'utf8')
    expect(terms).toContain('Processing fees are not returned when you refund a payment.')
    expect(refundButton).toContain("The original processing fee isn't returned.")
    expect(quotePage).toContain("The original processing fee isn't returned.")
    expect(refundButton).not.toMatch(/3\.5%|1% \+/)
  })

  it('puts the email header on owner mail and leaves the customer receipt led by the business', () => {
    const mail = ownerDailySummary('Maple Lawn', ['Joe — $50.00'], '50.00')
    expect(mail.html).toContain('https://servaiapay.com/email-header.png')
    expect(mail.html).toContain('alt="Servaia"')
    const receipt = receiptEmailHtml({
      kind: 'refund',
      customerName: 'Joe',
      businessName: 'Maple Lawn',
      services: 'Mow',
      amount: '50.00',
      date: 'Dec 15, 2026',
    })
    expect(receipt.indexOf('Maple Lawn')).toBeLessThan(receipt.indexOf('Powered by Servaia'))
    expect(receipt).toContain('alt="Powered by Servaia"')
    expect(receipt).not.toContain('email-header.png')
  })
})
