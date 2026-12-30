import { describe, expect, it } from 'vitest'
import { dayHeading, groupScheduledJobs, summaryDayKey, weekRangeLabel } from '../lib/jobs-board'
import { ownerDailySummary } from '../lib/receipt-copy'
import { todayKey } from '../lib/timezone'

describe('jobs board grouping', () => {
  it('puts undated scheduled jobs in Needs a date and past visits in Overdue', () => {
    const grouped = groupScheduledJobs([
      { id: 'quote', scheduled_for: null, job_status: 'scheduled' },
      { id: 'late', scheduled_for: '2026-12-29T15:00:00.000Z', job_status: 'scheduled' },
      { id: 'today', scheduled_for: '2026-12-30T13:00:00.000Z', job_status: 'scheduled' },
      { id: 'done', scheduled_for: '2026-12-28T13:00:00.000Z', job_status: 'completed' },
    ], 'America/New_York', '2026-12-30', '2026-12-30', '2027-01-05')
    expect(grouped.needsDate.map((job) => job.id)).toEqual(['quote'])
    expect(grouped.overdue.map((job) => job.id)).toEqual(['late'])
    expect(grouped.dated.map((job) => job.id)).toEqual(['today'])
  })

  it('labels the week and nearby days in plain dates', () => {
    expect(weekRangeLabel('2026-12-27', '2027-01-02')).toBe('Dec 27 – Jan 2')
    expect(dayHeading('2026-12-30', '2026-12-30')).toBe('Today')
    expect(dayHeading('2026-12-31', '2026-12-30')).toBe('Tomorrow')
    expect(dayHeading('2027-01-01', '2026-12-30')).toBe('Fri, Jan 1')
  })
})

describe('owner summary day', () => {
  it('summarizes the previous local day', () => {
    const now = new Date('2026-12-30T17:00:00.000Z')
    expect(summaryDayKey('America/New_York', now, todayKey)).toBe('2026-12-29')
    expect(summaryDayKey('America/Los_Angeles', new Date('2026-12-30T07:30:00.000Z'), todayKey)).toBe('2026-12-28')
  })

  it('says yesterday in the summary email', () => {
    const mail = ownerDailySummary('Maple Lawn', ['Joe — $50.00'], '50.00')
    expect(mail.subject).toContain('yesterday')
    expect(mail.html).toContain("yesterday's payments")
    expect(mail.html).not.toContain("today's payments")
  })
})
