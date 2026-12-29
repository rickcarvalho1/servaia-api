import { describe, expect, it } from 'vitest'
import {
  addUtcMonths,
  firstChargeDate,
  isChargeDue,
  isPastEndDate,
  monthlyAmountCents,
  nextChargeDate,
  validateRecurringSchedule,
} from '../lib/schedule'
import { nextRetryAt, retriesExhausted, retryIsDue } from '../lib/retries'

describe('recurring schedule math', () => {
  it('advances weekly, biweekly, and custom intervals', () => {
    expect(nextChargeDate('2026-01-01', 'weekly')).toBe('2026-01-08')
    expect(nextChargeDate('2026-01-01', 'biweekly')).toBe('2026-01-15')
    expect(nextChargeDate('2026-01-01', 'custom', 10)).toBe('2026-01-11')
  })

  it('clamps monthly charges to the last day of shorter months', () => {
    expect(nextChargeDate('2026-01-31', 'monthly')).toBe('2026-02-28')
    expect(addUtcMonths('2024-01-31', 1)).toBe('2024-02-29')
  })

  it('uses the start date as the first charge date', () => {
    expect(firstChargeDate('2026-03-15')).toBe('2026-03-15')
    expect(isChargeDue('2026-03-15', '2026-03-15')).toBe(true)
    expect(isChargeDue('2026-03-16', '2026-03-15')).toBe(false)
  })

  it('stops after the optional end date', () => {
    expect(isPastEndDate('2026-04-01', '2026-03-31')).toBe(true)
    expect(isPastEndDate('2026-03-31', '2026-03-31')).toBe(false)
  })

  it('rejects invalid custom intervals and date ranges', () => {
    expect(validateRecurringSchedule({ frequency: 'custom', startDate: '2026-01-01', customIntervalDays: 0 })).toMatch(/interval/)
    expect(validateRecurringSchedule({ frequency: 'monthly', startDate: '2026-02-01', endDate: '2026-01-01' })).toMatch(/End date/)
    expect(validateRecurringSchedule({ frequency: 'weekly', startDate: '2026-01-01' })).toBeNull()
  })

  it('converts recurring amounts to a monthly total', () => {
    expect(monthlyAmountCents(10000, 'monthly')).toBe(10000)
    expect(monthlyAmountCents(10000, 'weekly')).toBe(Math.round((10000 * 52) / 12))
  })
})

describe('retry schedule', () => {
  it('retries after 1, 3, and 5 days, then stops', () => {
    const failedAt = new Date('2026-01-01T00:00:00.000Z')
    expect(nextRetryAt(failedAt, 0)?.toISOString()).toBe('2026-01-02T00:00:00.000Z')
    expect(nextRetryAt(failedAt, 1)?.toISOString()).toBe('2026-01-04T00:00:00.000Z')
    expect(nextRetryAt(failedAt, 2)?.toISOString()).toBe('2026-01-06T00:00:00.000Z')
    expect(nextRetryAt(failedAt, 3)).toBeNull()
    expect(retriesExhausted(3)).toBe(true)
  })

  it('treats a retry as due once the timestamp has passed', () => {
    expect(retryIsDue('2026-01-02T00:00:00.000Z', new Date('2026-01-02T00:00:00.000Z'))).toBe(true)
    expect(retryIsDue('2026-01-03T00:00:00.000Z', new Date('2026-01-02T00:00:00.000Z'))).toBe(false)
  })
})
