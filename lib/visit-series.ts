import { addUtcDays, addUtcMonths, isIsoDate } from '@/lib/schedule'
import { zonedLocalToIso } from '@/lib/timezone'

export const VISIT_HORIZON_DAYS = 56

export type VisitFrequency = 'weekly' | 'biweekly' | 'four_weeks' | 'monthly' | 'custom'

export type VisitSeriesInput = {
  frequency: VisitFrequency
  customIntervalDays?: number | null
  startDate: string
  endDate?: string | null
  timeLocal: string
}

export function intervalDaysForVisit(
  frequency: VisitFrequency,
  customIntervalDays?: number | null,
): number | null {
  if (frequency === 'weekly') return 7
  if (frequency === 'biweekly') return 14
  if (frequency === 'four_weeks') return 28
  if (frequency === 'custom') {
    const days = Number(customIntervalDays)
    if (!Number.isInteger(days) || days < 1 || days > 365) return null
    return days
  }
  return null
}

export function nextVisitDate(
  currentDate: string,
  frequency: VisitFrequency,
  customIntervalDays?: number | null,
): string {
  if (frequency === 'monthly') return addUtcMonths(currentDate, 1)
  const days = intervalDaysForVisit(frequency, customIntervalDays)
  if (!days) throw new Error('Custom repeat needs a number of days')
  return addUtcDays(currentDate, days)
}

export function validateVisitSeries(input: VisitSeriesInput): string | null {
  if (!['weekly', 'biweekly', 'four_weeks', 'monthly', 'custom'].includes(input.frequency)) {
    return 'Choose how often to repeat'
  }
  if (!isIsoDate(input.startDate)) return 'Start date must be a day'
  if (input.endDate && !isIsoDate(input.endDate)) return 'End date must be a day'
  if (input.endDate && input.endDate < input.startDate) return 'End date must be on or after the first visit'
  if (input.frequency === 'custom' && intervalDaysForVisit('custom', input.customIntervalDays) == null) {
    return 'Custom repeat needs a number of days'
  }
  if (!/^\d{2}:\d{2}$/.test(input.timeLocal || '')) return 'Choose a time'
  return null
}

export function visitDatesInHorizon(input: VisitSeriesInput & {
  fromDate: string
  horizonDays?: number
  existingDates?: string[]
  skippedDates?: string[]
}): string[] {
  const horizonEnd = addUtcDays(input.fromDate, input.horizonDays ?? VISIT_HORIZON_DAYS)
  const blocked = new Set([...(input.existingDates || []), ...(input.skippedDates || [])])
  const dates: string[] = []
  let cursor = input.startDate
  let guard = 0
  while (cursor <= horizonEnd && guard < 400) {
    guard += 1
    if (input.endDate && cursor > input.endDate) break
    if (cursor >= input.fromDate && !blocked.has(cursor)) dates.push(cursor)
    const next = nextVisitDate(cursor, input.frequency, input.customIntervalDays)
    if (next <= cursor) break
    cursor = next
  }
  return dates
}

export function visitScheduledFor(dateKey: string, timeLocal: string, timeZone: string): string {
  return zonedLocalToIso(dateKey, timeLocal, timeZone)
}

export function seriesPriceAtCompletion(input: {
  fixedPrice?: number | null
  savedPrices: number[]
}): number {
  if (input.fixedPrice != null && Number(input.fixedPrice) > 0) return Number(input.fixedPrice)
  return input.savedPrices.reduce((sum, price) => sum + Number(price || 0), 0)
}

export function doubleChargeWarning(hasActivePlan: boolean, hasActiveSeries: boolean): string | null {
  if (hasActivePlan && hasActiveSeries) {
    return 'This customer already has a fixed-date repeat plan. A repeat visit series could charge twice. Continue only if that is intended.'
  }
  return null
}
