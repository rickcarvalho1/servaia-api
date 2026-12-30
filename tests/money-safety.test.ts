import { describe, expect, it } from 'vitest'
import { cashMarkBlocked, completionDecision } from '../lib/job-claim'
import { cardChargeBlocked } from '../lib/offline-payments'
import { buildReports, chartGrain, chartLabel, fillDaySeries, previousPeriodCopy, sparseChartLabels } from '../lib/reports'
import { undoOfflinePayment } from '../lib/offline-payments-server'

describe('report math', () => {
  const base = {
    customers: [],
    invoices: [],
    timeZone: 'America/New_York',
    previousStart: '2026-11-01',
    previousEnd: '2026-11-30',
  }

  it('counts a refunded payment in collected and subtracts the refund once', () => {
    const report = buildReports({
      ...base,
      start: '2026-12-01',
      end: '2026-12-31',
      payments: [
        { id: 'joe', amount: 50, amount_received: 50, payment_status: 'charged', completed_at: '2026-12-15T16:00:00.000Z', customers: { payment_method: 'card' } },
        { id: 'riley', amount: 40, amount_received: 40, payment_status: 'paid', completed_at: '2026-12-28T16:00:00.000Z', customers: { payment_method: 'cash_check' } },
        { id: 'refund', amount: 20, amount_received: 20, amount_refunded: 20, payment_status: 'refunded', completed_at: '2026-12-10T16:00:00.000Z', refunded_at: '2026-12-10T18:00:00.000Z', customers: { payment_method: 'card' } },
      ],
    })
    expect(report.sales.collected).toBe(110)
    expect(report.sales.grossSales).toBe(110)
    expect(report.sales.refunds).toBe(20)
    expect(report.sales.netSales).toBe(90)
    expect(report.sales.processingFees).toBe(2.05)
    expect(report.sales.totalCollected).toBe(90)
    expect(report.sales.netTotal).toBe(87.95)
    expect(report.sales.afterFees).toBe(87.95)
    expect(report.sales.summaryMethods).toEqual([
      { name: 'Card', amount: 50 },
      { name: 'Cash', amount: 40 },
    ])
  })

  it('reconciles partial refunds, cash, check, and ACH in the sales summary', () => {
    const report = buildReports({
      ...base,
      start: '2026-12-01',
      end: '2026-12-31',
      payments: [
        { id: 'partial', amount: 100, amount_received: 100, amount_refunded: 25, payment_status: 'charged', completed_at: '2026-12-12T16:00:00.000Z', refunded_at: '2026-12-13T16:00:00.000Z', payment_method_type: 'card', customers: { payment_method: 'card' } },
        { id: 'cash', amount: 40, amount_received: 40, payment_status: 'paid', paid_method: 'cash', completed_at: '2026-12-14T16:00:00.000Z', customers: { payment_method: 'cash_check' } },
        { id: 'check', amount: 30, amount_received: 30, payment_status: 'paid', paid_method: 'check', completed_at: '2026-12-15T16:00:00.000Z', customers: { payment_method: 'cash_check' } },
        { id: 'ach', amount: 100, amount_received: 100, payment_status: 'charged', payment_method_type: 'us_bank_account', completed_at: '2026-12-16T16:00:00.000Z', customers: { payment_method: 'card' } },
      ],
    })
    expect(report.sales.grossSales).toBe(270)
    expect(report.sales.refunds).toBe(25)
    expect(report.sales.netSales).toBe(245)
    expect(report.sales.summaryMethods).toEqual([
      { name: 'Card', amount: 75 },
      { name: 'Bank (ACH)', amount: 100 },
      { name: 'Cash', amount: 40 },
      { name: 'Check', amount: 30 },
    ])
    expect(report.sales.processingFees).toBeCloseTo(2.85 + 1.5, 2)
    expect(report.sales.netTotal).toBeCloseTo(245 - report.sales.processingFees, 2)
    expect(report.sales.summaryMethods.reduce((sum, row) => sum + row.amount, 0)).toBe(report.sales.totalCollected)
  })

  it('counts a partial refund without dropping the original collection', () => {
    const report = buildReports({
      ...base,
      start: '2026-12-01',
      end: '2026-12-31',
      payments: [
        { id: 'partial', amount: 100, amount_received: 100, amount_refunded: 25, payment_status: 'charged', completed_at: '2026-12-12T16:00:00.000Z', refunded_at: '2026-12-13T16:00:00.000Z', customers: { payment_method: 'card' } },
      ],
    })
    expect(report.sales.collected).toBe(100)
    expect(report.sales.refunds).toBe(25)
  })

  it('puts a later refund in the refund month, not the payment month', () => {
    const payment = { id: 'later', amount: 80, amount_received: 80, amount_refunded: 80, payment_status: 'refunded', completed_at: '2026-12-20T16:00:00.000Z', refunded_at: '2027-01-04T16:00:00.000Z', customers: { payment_method: 'card' } }
    const december = buildReports({ ...base, start: '2026-12-01', end: '2026-12-31', payments: [payment] })
    const january = buildReports({ ...base, start: '2027-01-01', end: '2027-01-31', payments: [payment] })
    expect(december.sales.collected).toBe(80)
    expect(december.sales.refunds).toBe(0)
    expect(january.sales.collected).toBe(0)
    expect(january.sales.refunds).toBe(80)
  })

  it('fills every day in the range and labels dates without ISO strings', () => {
    const report = buildReports({
      ...base,
      start: '2026-12-01',
      end: '2026-12-03',
      payments: [
        { id: 'gap', amount: 50, amount_received: 50, payment_status: 'charged', completed_at: '2026-12-02T16:00:00.000Z', customers: { payment_method: 'card' } },
      ],
    })
    expect(report.sales.byDay.map((row) => row.date)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03'])
    expect(report.sales.byDay.map((row) => row.amount)).toEqual([0, 50, 0])
    expect(chartLabel('2026-12-10')).toBe('Dec 10')
    expect(fillDaySeries('2026-12-10', '2026-12-10', {})).toEqual([{ date: '2026-12-10', amount: 0 }])
    expect(previousPeriodCopy('month', 0)).toBe('No sales last month')
    expect(sparseChartLabels(Array.from({ length: 29 }, (_, index) => `2026-12-${String(index + 1).padStart(2, '0')}`))).toEqual(['2026-12-01', '2026-12-10', '2026-12-20', '2026-12-29'])
    expect(chartGrain('month', 29)).toBe('day')
    expect(chartGrain('year', 365)).toBe('month')
    expect(chartGrain('custom', 90)).toBe('week')
  })
})

describe('job completion races', () => {
  it('lets only the first finish claim a scheduled job', () => {
    expect(completionDecision({ job_status: 'scheduled' })).toBe('claim')
    expect(completionDecision({ job_status: 'completing', completion_claimed_at: '2026-12-29T20:00:00.000Z' })).toBe('busy')
    expect(completionDecision({ job_status: 'completed', payment_status: 'charged' })).toBe('already')
  })

  it('blocks cash marking while a card finish is in progress', () => {
    expect(cashMarkBlocked({ job_status: 'completing', payment_status: 'pending' })).toMatch(/being finished/)
    expect(cardChargeBlocked({ payment_status: 'paid', amount: 40, amount_received: 40 })).toMatch(/already marked paid/)
  })

  it('treats a retry after a lost signal as already done', () => {
    expect(completionDecision({ job_status: 'completed', payment_status: 'charged' })).toBe('already')
  })

  it('does not charge a card when a cash mark is undone', () => {
    expect(undoOfflinePayment.toString()).not.toContain('chargeCustomerOnFile')
    expect(undoOfflinePayment.toString()).not.toContain('stripe')
  })
})
