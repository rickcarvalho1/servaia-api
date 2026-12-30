import { addDaysKey, zonedDateKey } from '@/lib/timezone'

export type BoardJob = {
  id: string
  scheduled_for?: string | null
  job_status?: string | null
  payment_status?: string | null
}

export function summaryDayKey(timeZone: string, now = new Date(), todayKeyFn: (timeZone: string, now?: Date) => string): string {
  return addDaysKey(todayKeyFn(timeZone, now), -1)
}

export function weekRangeLabel(startKey: string, endKey: string): string {
  const start = new Date(`${startKey}T12:00:00Z`)
  const end = new Date(`${endKey}T12:00:00Z`)
  const startText = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(start)
  const endText = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(end)
  return `${startText} – ${endText}`
}

export function dayHeading(dayKey: string, todayKey: string): string {
  if (dayKey === todayKey) return 'Today'
  if (dayKey === addDaysKey(todayKey, 1)) return 'Tomorrow'
  const date = new Date(`${dayKey}T12:00:00Z`)
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(date)
}

export function groupScheduledJobs<T extends BoardJob>(
  jobs: T[],
  timeZone: string,
  todayKey: string,
  weekStart?: string,
  weekEnd?: string,
) {
  const needsDate: T[] = []
  const overdue: T[] = []
  const dated: T[] = []
  for (const job of jobs) {
    if (job.job_status && job.job_status !== 'scheduled') continue
    if (!job.scheduled_for) {
      needsDate.push(job)
      continue
    }
    const day = zonedDateKey(job.scheduled_for, timeZone)
    const inWeek = (!weekStart || day >= weekStart) && (!weekEnd || day <= weekEnd)
    if (inWeek) dated.push(job)
    else if (day < todayKey) overdue.push(job)
  }
  const byTime = (a: T, b: T) => String(a.scheduled_for || '').localeCompare(String(b.scheduled_for || ''))
  return {
    needsDate,
    overdue: overdue.sort(byTime),
    dated: dated.sort(byTime),
  }
}

export function repeatPatternLabel(frequency?: string | null, customDays?: number | null): string | null {
  if (frequency === 'weekly') return 'Repeats weekly'
  if (frequency === 'biweekly') return 'Repeats every 2 weeks'
  if (frequency === 'four_weeks') return 'Repeats every 4 weeks'
  if (frequency === 'monthly') return 'Repeats monthly'
  if (frequency === 'custom' && customDays) return `Repeats every ${customDays} days`
  return frequency ? 'Repeats' : null
}
