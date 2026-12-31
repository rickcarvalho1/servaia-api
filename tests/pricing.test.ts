import { describe, expect, it } from 'vitest'
import { resolveCustomerPrices, resolveServicePrice } from '../lib/pricing'
import { applyRaise, canUndoLine, previewRaise, roundRaisedPrice } from '../lib/raise-prices'
import { csvSafeCell, toCsv } from '../lib/csv'
import { buildReports } from '../lib/reports'
import { buildQuickBooksExport, rangesOverlap, stableInvoiceNumber } from '../lib/quickbooks'
import { cardChargeBlocked, collectedAmount, nextStatusAfterReceipt, remainingBalance } from '../lib/offline-payments'
import { crewCanChargeJob, crewCanEditPrice } from '../lib/job-access'
import { partnerCards } from '../lib/partners'
import { periodRange, zonedDateKey } from '../lib/timezone'
import { readFileSync } from 'fs'

describe('customer pricing', () => {
  it('uses the saved customer price, otherwise the default', () => {
    expect(resolveServicePrice(50, 100)).toEqual({ price: 100, isCustom: true, defaultPrice: 50 })
    expect(resolveServicePrice(50, null).price).toBe(50)
    const rows = resolveCustomerPrices(
      [{ id: 'mow', name: 'Mow', default_price: 50 }],
      [{ service_id: 'mow', price: 100 }],
    )
    expect(rows[0].price).toBe(100)
    expect(rows[0].isCustom).toBe(true)
  })
})

describe('raise prices', () => {
  it('rounds and never goes below zero', () => {
    expect(applyRaise(50, { kind: 'percent', value: 10, rounding: 'exact' })).toBe(55)
    expect(applyRaise(52, { kind: 'dollars', value: 3, rounding: 'nearest_five' })).toBe(55)
    expect(roundRaisedPrice(-4, 'exact')).toBe(0)
  })

  it('previews defaults, customer prices, and optional recurring plans', () => {
    const lines = previewRaise({
      input: { kind: 'dollars', value: 5, rounding: 'exact', scope: 'both', includeRecurring: true },
      services: [{ id: 'mow', name: 'Mow', default_price: 50 }],
      customerPrices: [{ customer_id: 'sam', service_id: 'mow', price: 100, customer_name: 'Sam', service_name: 'Mow' }],
      recurringPlans: [{ id: 'plan', amount_cents: 5000, description: 'Weekly', customer_name: 'Joe', status: 'active' }],
    })
    expect(lines.map((line) => line.newPrice)).toEqual([55, 105, 55])
  })

  it('undo does not overwrite a later edit', () => {
    expect(canUndoLine(55, 55)).toBe(true)
    expect(canUndoLine(60, 55)).toBe(false)
  })
})

describe('offline payments', () => {
  it('counts only money received and keeps remaining balance', () => {
    expect(collectedAmount({ amount: 100, amount_received: 40, payment_status: 'partial' })).toBe(40)
    expect(collectedAmount({ amount: 100, payment_status: 'needs_review' })).toBe(0)
    expect(collectedAmount({ amount: 100, payment_status: 'manual_collection' })).toBe(0)
    expect(remainingBalance({ amount: 100, amount_received: 40, payment_status: 'partial' })).toBe(60)
    expect(nextStatusAfterReceipt(100, 40)).toBe('partial')
    expect(nextStatusAfterReceipt(100, 100)).toBe('paid')
  })

  it('blocks a card charge on an amount already marked paid', () => {
    expect(cardChargeBlocked({ payment_status: 'paid', amount: 50, amount_received: 50 })).toMatch(/already marked paid/)
    expect(cardChargeBlocked({ payment_status: 'partial', amount: 50, amount_received: 20 })).toMatch(/remaining balance/)
    expect(cardChargeBlocked({ payment_status: 'needs_review', amount: 50 })).toMatch(/needs review/)
  })
})

describe('permissions', () => {
  const crew = { user: { id: 'u' } as any, memberId: 'm', businessId: 'b', role: 'tech' as const, fullName: 'Casey Crew', email: null }
  it('lets crew charge only assigned jobs and blocks price edits by default', () => {
    expect(crewCanChargeJob({ membership: crew, assignedTo: 'Casey Crew' })).toBe(true)
    expect(crewCanChargeJob({ membership: crew, assignedTo: 'Someone Else' })).toBe(false)
    expect(crewCanEditPrice({ membership: crew, allowCrewPriceEdits: false })).toBe(false)
  })
})

describe('reports and QuickBooks', () => {
  it('uses timezone dates and leaves unpaid cash out of collected', () => {
    expect(zonedDateKey('2026-12-30T03:00:00.000Z', 'America/New_York')).toBe('2026-12-29')
    const report = buildReports({
      payments: [
        { id: '1', amount: 50, payment_status: 'charged', completed_at: '2026-12-15T16:00:00.000Z', customers: { full_name: 'Joe' }, job_services: [{ name: 'Mow', price_charged: 50 }] },
        { id: '2', amount: 40, amount_received: 0, payment_status: 'unpaid', job_status: 'completed', completed_at: '2026-12-16T16:00:00.000Z', customers: { full_name: 'Riley' } },
        { id: '3', amount: 20, payment_status: 'refunded', completed_at: '2026-12-10T16:00:00.000Z', customers: { full_name: 'Joe' } },
      ],
      customers: [{ id: 'joe', full_name: 'Joe', created_at: '2026-12-01T00:00:00.000Z', card_status: 'active' }],
      invoices: [],
      timeZone: 'America/New_York',
      start: '2026-12-01',
      end: '2026-12-31',
      previousStart: '2026-11-01',
      previousEnd: '2026-11-30',
    })
    expect(report.sales.collected).toBe(70)
    expect(report.sales.refunds).toBe(20)
    expect(report.sales.afterFees).toBeCloseTo(70 - 20 - report.sales.servaiaFees, 2)
    expect(report.unpaid.cashToCollect).toHaveLength(1)
  })

  it('builds journal files with stable invoice numbers and warns on overlap', () => {
    const exported = buildQuickBooksExport({
      payments: [
        { id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', amount: 50, amount_received: 50, payment_status: 'charged', completed_at: '2026-12-15T16:00:00.000Z', customers: { full_name: 'Joe' }, job_services: [{ name: 'Mow', price_charged: 50 }] },
      ],
      customers: [{ id: 'joe', full_name: 'Joe' }],
      services: [{ name: 'Mow', default_price: 50 }],
      timeZone: 'America/New_York',
      start: '2026-12-01',
      end: '2026-12-31',
    })
    const journals = exported.files.find((file) => file.kind === 'journals')
    expect(journals?.csv).toContain('Journal No.')
    expect(journals?.csv).toContain(stableInvoiceNumber('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'))
    expect(rangesOverlap('2026-12-01', '2026-12-31', '2026-12-15', '2027-01-02')).toBe(true)
  })

  it('guards CSV cells against spreadsheet formulas', () => {
    expect(csvSafeCell('=1+1')).toBe(`"'=1+1"`)
    expect(toCsv([['Name'], ['=cmd']])).toContain(`"'=cmd"`)
  })
})

describe('partners and migrations', () => {
  it('hides partner cards when URLs are unset', () => {
    expect(partnerCards({})).toEqual([])
    expect(partnerCards({ PARTNER_BOOKKEEPING_URL: 'https://example.test/books' })).toHaveLength(1)
  })

  it('dates new migrations after prospect consent and checks duplicates', () => {
    const pricing = readFileSync('supabase/migrations/20270101_customer_pricing.sql', 'utf8')
    const offline = readFileSync('supabase/migrations/20270105_offline_payments.sql', 'utf8')
    expect(pricing).toContain('Duplicate customer_services rows exist')
    expect(offline).toContain("payment_status = 'needs_review'")
    expect(offline).toContain("payment_status = 'manual_collection'")
  })
})

describe('period helpers', () => {
  it('includes this year and last year', () => {
    const year = periodRange('year', 'America/New_York', undefined, undefined, new Date('2026-12-30T15:00:00.000Z'))
    expect(year.start).toBe('2026-01-01')
    const last = periodRange('last_year', 'America/New_York', undefined, undefined, new Date('2026-12-30T15:00:00.000Z'))
    expect(last.start).toBe('2025-01-01')
  })
})
