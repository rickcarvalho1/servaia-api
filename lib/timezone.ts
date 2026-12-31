export const DEFAULT_TIMEZONE = 'America/New_York'

export function resolveTimeZone(stored?: string | null, viewer?: string | null): string {
  const value = (stored || viewer || '').trim()
  if (!value) return DEFAULT_TIMEZONE
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date())
    return value
  } catch {
    return DEFAULT_TIMEZONE
  }
}

export function zonedParts(iso: string, timeZone: string): {
  year: number
  month: number
  day: number
  hour: number
  minute: number
} {
  const date = new Date(iso)
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value || 0)
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour'),
    minute: read('minute'),
  }
}

export function todayKey(timeZone: string, now = new Date()): string {
  return zonedDateKey(now.toISOString(), timeZone)
}

export function formatBusinessDate(iso: string | Date, timeZone: string): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date)
}

export function monthKey(timeZone: string, now = new Date()): string {
  return todayKey(timeZone, now).slice(0, 7)
}

export function browserTimeZone(): string {
  try {
    return resolveTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone)
  } catch {
    return DEFAULT_TIMEZONE
  }
}

export function zonedDateKey(iso: string, timeZone: string): string {
  const parts = zonedParts(iso, timeZone)
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`
}

export function startOfZonedDay(dateKey: string, timeZone: string): Date {
  const guess = new Date(`${dateKey}T00:00:00.000Z`)
  for (let hour = -14; hour <= 14; hour += 1) {
    const candidate = new Date(guess.getTime() + hour * 3600000)
    if (zonedDateKey(candidate.toISOString(), timeZone) === dateKey) {
      const parts = zonedParts(candidate.toISOString(), timeZone)
      if (parts.hour === 0 && parts.minute === 0) return candidate
    }
  }
  return guess
}

export function formatBusinessTime(iso: string | Date, timeZone: string): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

export function zonedDayRange(dateKey: string, timeZone: string): { start: string; end: string } {
  const start = startOfZonedDay(dateKey, timeZone)
  const end = startOfZonedDay(addDaysKey(dateKey, 1), timeZone)
  return { start: start.toISOString(), end: end.toISOString() }
}

export function zonedLocalToIso(dateKey: string, time: string, timeZone: string): string {
  const [hour, minute] = String(time || '08:00').split(':').map(Number)
  const start = startOfZonedDay(dateKey, timeZone).getTime()
  let fallback: string | null = null
  for (let offset = 0; offset <= 26 * 60; offset += 1) {
    const candidate = new Date(start + offset * 60000)
    const iso = candidate.toISOString()
    if (zonedDateKey(iso, timeZone) !== dateKey) {
      if (fallback) break
      continue
    }
    const parts = zonedParts(iso, timeZone)
    if (parts.hour === hour && parts.minute === minute) return iso
    if (!fallback && (parts.hour > hour || (parts.hour === hour && parts.minute > minute))) {
      fallback = iso
    }
  }
  return fallback || new Date(start).toISOString()
}

export function addDaysKey(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split('-').map(Number)
  const next = new Date(Date.UTC(year, month - 1, day + days))
  return next.toISOString().slice(0, 10)
}

export type ReportPeriod =
  | 'today'
  | 'week'
  | 'month'
  | 'year'
  | 'last_year'
  | 'custom'
  | 'all'

export function periodRange(
  period: ReportPeriod,
  timeZone: string,
  customStart?: string,
  customEnd?: string,
  now = new Date(),
  anchor?: string,
): { start: string | null; end: string | null; previousStart: string | null; previousEnd: string | null } {
  const today = anchor && /^\d{4}-\d{2}-\d{2}$/.test(anchor) ? anchor : zonedDateKey(now.toISOString(), timeZone)
  if (period === 'all') {
    return { start: null, end: null, previousStart: null, previousEnd: null }
  }
  if (period === 'custom' && customStart && customEnd) {
    const days = Math.max(1, Math.round((Date.parse(`${customEnd}T00:00:00Z`) - Date.parse(`${customStart}T00:00:00Z`)) / 86400000) + 1)
    return {
      start: customStart,
      end: customEnd,
      previousStart: addDaysKey(customStart, -days),
      previousEnd: addDaysKey(customStart, -1),
    }
  }
  if (period === 'today') {
    return { start: today, end: today, previousStart: addDaysKey(today, -1), previousEnd: addDaysKey(today, -1) }
  }
  if (period === 'week') {
    const weekday = new Date(`${today}T12:00:00Z`).getUTCDay()
    const start = addDaysKey(today, -weekday)
    return { start, end: today, previousStart: addDaysKey(start, -7), previousEnd: addDaysKey(start, -1) }
  }
  if (period === 'month') {
    const start = `${today.slice(0, 7)}-01`
    const prevEnd = addDaysKey(start, -1)
    const prevStart = `${prevEnd.slice(0, 7)}-01`
    return { start, end: today, previousStart: prevStart, previousEnd: prevEnd }
  }
  if (period === 'year') {
    const year = today.slice(0, 4)
    return { start: `${year}-01-01`, end: today, previousStart: `${Number(year) - 1}-01-01`, previousEnd: `${Number(year) - 1}-12-31` }
  }
  if (period === 'last_year') {
    const year = Number(today.slice(0, 4)) - 1
    return { start: `${year}-01-01`, end: `${year}-12-31`, previousStart: `${year - 1}-01-01`, previousEnd: `${year - 1}-12-31` }
  }
  return { start: null, end: null, previousStart: null, previousEnd: null }
}

export function inDateRange(iso: string | null | undefined, timeZone: string, start: string | null, end: string | null): boolean {
  if (!iso) return false
  const key = zonedDateKey(iso, timeZone)
  if (start && key < start) return false
  if (end && key > end) return false
  return true
}
