export type RecurringFrequency = 'weekly' | 'biweekly' | 'monthly' | 'custom'

export type RecurringScheduleInput = {
  frequency: RecurringFrequency
  customIntervalDays?: number | null
  startDate: string
  endDate?: string | null
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function isIsoDate(value: string | null | undefined): value is string {
  if (!value || !DATE_RE.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

export function parseIsoDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

export function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function todayIso(now = new Date()): string {
  return formatIsoDate(now)
}

export function addUtcDays(isoDate: string, days: number): string {
  const date = parseIsoDate(isoDate)
  date.setUTCDate(date.getUTCDate() + days)
  return formatIsoDate(date)
}

export function addUtcMonths(isoDate: string, months: number): string {
  const date = parseIsoDate(isoDate)
  const day = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() + months)
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  date.setUTCDate(Math.min(day, lastDay))
  return formatIsoDate(date)
}

export function intervalDaysForFrequency(
  frequency: RecurringFrequency,
  customIntervalDays?: number | null,
): number | null {
  if (frequency === 'weekly') return 7
  if (frequency === 'biweekly') return 14
  if (frequency === 'custom') {
    const days = Number(customIntervalDays)
    if (!Number.isInteger(days) || days < 1 || days > 365) return null
    return days
  }
  return null
}

export function nextChargeDate(
  currentDate: string,
  frequency: RecurringFrequency,
  customIntervalDays?: number | null,
): string {
  if (frequency === 'monthly') return addUtcMonths(currentDate, 1)
  const days = intervalDaysForFrequency(frequency, customIntervalDays)
  if (!days) {
    throw new Error('Custom frequency requires an interval between 1 and 365 days')
  }
  return addUtcDays(currentDate, days)
}

export function firstChargeDate(startDate: string): string {
  return startDate
}

export function isChargeDue(nextChargeDateValue: string, today = todayIso()): boolean {
  return nextChargeDateValue <= today
}

export function isPastEndDate(chargeDate: string, endDate?: string | null): boolean {
  return Boolean(endDate && chargeDate > endDate)
}

export function validateRecurringSchedule(input: RecurringScheduleInput): string | null {
  if (!['weekly', 'biweekly', 'monthly', 'custom'].includes(input.frequency)) {
    return 'Frequency must be weekly, biweekly, monthly, or custom'
  }
  if (!isIsoDate(input.startDate)) return 'Start date must be YYYY-MM-DD'
  if (input.endDate && !isIsoDate(input.endDate)) return 'End date must be YYYY-MM-DD'
  if (input.endDate && input.endDate < input.startDate) {
    return 'End date must be on or after the start date'
  }
  if (input.frequency === 'custom' && intervalDaysForFrequency('custom', input.customIntervalDays) == null) {
    return 'Custom frequency needs an interval between 1 and 365 days'
  }
  return null
}

/** Monthly equivalent used by the dashboard widget. */
export function monthlyAmountCents(
  amountCents: number,
  frequency: RecurringFrequency,
  customIntervalDays?: number | null,
): number {
  if (amountCents <= 0) return 0
  if (frequency === 'weekly') return Math.round((amountCents * 52) / 12)
  if (frequency === 'biweekly') return Math.round((amountCents * 26) / 12)
  if (frequency === 'monthly') return amountCents
  const days = intervalDaysForFrequency('custom', customIntervalDays) || 30
  return Math.round((amountCents * 30) / days)
}
