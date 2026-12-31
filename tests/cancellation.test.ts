import { describe, expect, it } from 'vitest'
import { calculateApplicationFeeCents } from '../lib/fees'
import { cancellationChargeBreakdown, cancellationFeeCents, cancellationReceiptText, cancellationWindowOpen } from '../lib/cancellation'
import { buildReports } from '../lib/reports'
import { buildQuickBooksExport } from '../lib/quickbooks'

describe('cancellation fees', () => {
  it('is off by default and calculates flat or percent fees', () => {
    expect(cancellationFeeCents(12000, { cancellation_fee_enabled: false, cancellation_fee_amount: 40 })).toBe(0)
    expect(cancellationFeeCents(12000, { cancellation_fee_enabled: true, cancellation_fee_type: 'flat', cancellation_fee_amount: 40 })).toBe(4000)
    expect(cancellationFeeCents(12000, { cancellation_fee_enabled: true, cancellation_fee_type: 'percent', cancellation_fee_amount: 50 })).toBe(6000)
  })

  it('opens only inside the notice window', () => {
    const start = '2026-12-30T18:00:00.000Z'
    expect(cancellationWindowOpen(start, new Date('2026-12-30T10:00:00.000Z'), 24)).toBe(true)
    expect(cancellationWindowOpen(start, new Date('2026-12-29T10:00:00.000Z'), 24)).toBe(false)
  })

  it('uses the normal card application fee and a plain receipt', () => {
    expect(cancellationChargeBreakdown(4000).applicationFeeCents).toBe(calculateApplicationFeeCents(4000))
    expect(cancellationReceiptText('Maple Clean', '40.00', 'Standard clean', 'Dec 30')).toBe(
      'Maple Clean charged $40.00 cancellation fee for Standard clean on Dec 30. Sent via Servaia.',
    )
  })

  it('reports cancellation fees on their own line and in QuickBooks', () => {
    const report = buildReports({
      start: '2026-12-01',
      end: '2026-12-31',
      previousStart: '2026-11-01',
      previousEnd: '2026-11-30',
      timeZone: 'America/New_York',
      payments: [{
        id: 'job-2',
        amount: 120,
        payment_status: 'unpaid',
        job_status: 'cancelled',
        completed_at: '2026-12-12T16:00:00.000Z',
        cancelled_at: '2026-12-12T16:00:00.000Z',
        cancellation_fee_amount: 40,
        cancellation_fee_status: 'charged',
      }],
      customers: [],
      invoices: [],
    })
    expect(report.sales.grossSales).toBe(0)
    expect(report.sales.cancellationFees).toBe(40)
    expect(report.sales.totalCollected).toBe(40)
    expect(report.sales.summaryMethods).toEqual([{ name: 'Card', amount: 40 }])

    const exported = buildQuickBooksExport({
      payments: [{
        id: 'job-2',
        amount: 120,
        payment_status: 'unpaid',
        cancelled_at: '2026-12-12T16:00:00.000Z',
        cancellation_fee_amount: 40,
        cancellation_fee_status: 'charged',
        customers: { full_name: 'Pat Clean' },
      }],
      customers: [],
      services: [],
      timeZone: 'America/New_York',
      start: '2026-12-01',
      end: '2026-12-31',
    })
    expect(exported.files.find((file) => file.kind === 'journals')?.csv).toContain('Cancellation fees')
  })
})
