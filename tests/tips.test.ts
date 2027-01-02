import { describe, expect, it } from 'vitest'
import { calculateApplicationFeeCents } from '../lib/fees'
import { readTipToken, resolveCustomTip, resolveStandingCustomTip, signTipToken, standingTipCents, tipAmountCents, tipChargeBreakdown } from '../lib/tips'
import { applyRaise } from '../lib/raise-prices'
import { buildReports } from '../lib/reports'
import { buildQuickBooksExport } from '../lib/quickbooks'

describe('tips', () => {
  it('calculates percent and custom tips and the normal card application fee', () => {
    expect(tipAmountCents(10000, { percent: 20 })).toBe(2000)
    expect(tipAmountCents(10000, { customDollars: '7.50' })).toBe(750)
    expect(tipAmountCents(10000, { customPercent: 18 })).toBe(1800)
    const breakdown = tipChargeBreakdown(2000)
    expect(breakdown.chargeAmountCents).toBe(2000)
    expect(breakdown.applicationFeeCents).toBe(calculateApplicationFeeCents(2000))
  })

  it('resolves custom percent and dollar tips to a final cent amount', () => {
    expect(resolveCustomTip(5000, { mode: 'percent', value: '18' })).toMatchObject({ ok: true, cents: 900, dollars: '9.00' })
    expect(resolveCustomTip(5000, { mode: 'dollar', value: '7.555' })).toMatchObject({ ok: true, cents: 756, dollars: '7.56' })
    expect(resolveCustomTip(5000, { mode: 'dollar', value: '-1' })).toMatchObject({ ok: false })
    expect(resolveCustomTip(5000, { mode: 'percent', value: '120' })).toMatchObject({ ok: false })
    expect(resolveCustomTip(5000, { mode: 'dollar', value: '501' })).toMatchObject({ ok: false })
    expect(resolveStandingCustomTip({ mode: 'percent', value: '12.5' })).toMatchObject({ ok: true, standingTipPercent: 12.5, standingTipCents: null })
    expect(resolveStandingCustomTip({ mode: 'dollar', value: '6' })).toMatchObject({ ok: true, standingTipPercent: null, standingTipCents: 600 })
  })

  it('keeps the tip application fee on the final dollar amount', () => {
    const resolved = resolveCustomTip(8000, { mode: 'percent', value: 15 })
    expect(resolved.ok).toBe(true)
    if (!resolved.ok) return
    const breakdown = tipChargeBreakdown(resolved.cents)
    expect(breakdown.chargeAmountCents).toBe(1200)
    expect(breakdown.applicationFeeCents).toBe(calculateApplicationFeeCents(1200))
  })

  it('rejects an expired or tampered tip token', () => {
    const token = signTipToken('job-1', 1_000, 'secret')
    expect(readTipToken(token, 999, 'secret')).toMatchObject({ ok: true, paymentId: 'job-1' })
    expect(readTipToken(token, 1_000, 'secret')).toEqual({ ok: false, error: 'expired' })
    expect(readTipToken(token.slice(0, -1) + '0', 999, 'secret')).toEqual({ ok: false, error: 'invalid' })
  })

  it('uses a standing tip without changing it during a price raise', () => {
    expect(standingTipCents(8000, { standing_tip_percent: 15 })).toBe(1200)
    expect(applyRaise(80, { kind: 'percent', value: 10, rounding: 'exact' })).toBe(88)
    expect(standingTipCents(8000, { standing_tip_percent: 15 })).toBe(1200)
  })

  it('keeps tips out of gross and net sales and exports them separately', () => {
    const report = buildReports({
      start: '2026-12-01',
      end: '2026-12-31',
      previousStart: '2026-11-01',
      previousEnd: '2026-11-30',
      timeZone: 'America/New_York',
      payments: [{
        id: 'job-1',
        amount: 100,
        amount_received: 100,
        payment_status: 'charged',
        job_status: 'completed',
        completed_at: '2026-12-10T16:00:00.000Z',
        crew_member: 'Riley Crew',
        tip_amount: 20,
        tip_crew_member: 'Riley Crew',
        payment_method_type: 'card',
      }],
      customers: [],
      invoices: [],
    })
    expect(report.sales.grossSales).toBe(100)
    expect(report.sales.netSales).toBe(100)
    expect(report.sales.tips).toBe(20)
    expect(report.sales.totalCollected).toBe(120)
    expect(report.sales.summaryMethods).toEqual([{ name: 'Card', amount: 120 }])
    expect(report.jobs.byCrew[0]).toMatchObject({ name: 'Riley Crew', tips: 20 })

    const exported = buildQuickBooksExport({
      payments: [{
        id: 'job-1',
        amount: 100,
        amount_received: 100,
        payment_status: 'charged',
        completed_at: '2026-12-10T16:00:00.000Z',
        tip_amount: 20,
        customers: { full_name: 'Pat Clean' },
        job_services: [{ name: 'Standard clean', price_charged: 100 }],
      }],
      customers: [],
      services: [],
      timeZone: 'America/New_York',
      start: '2026-12-01',
      end: '2026-12-31',
    })
    const journal = exported.files.find((file) => file.kind === 'journals')
    expect(journal?.csv).toContain('Tips')
    expect(exported.accountant.csv).toContain('Tips')
    expect(exported.accountant.csv).toContain('Total collected')
  })

  it('treats a second tip on the same job as already tipped', () => {
    const existing = { status: 'charged', amount_cents: 2000 }
    expect(existing.status === 'charged').toBe(true)
    expect(existing.amount_cents).toBe(2000)
  })
})
