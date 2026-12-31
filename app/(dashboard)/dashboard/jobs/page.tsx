'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { collectionLabel } from '@/lib/offline-payments'
import { dayHeading, groupScheduledJobs, weekRangeLabel } from '@/lib/jobs-board'
import { addDaysKey, formatBusinessDate, formatBusinessTime, resolveTimeZone, todayKey, zonedDateKey, zonedDayRange } from '@/lib/timezone'

export default function JobsPage() {
  const supabase = createClient()
  const [scheduled, setScheduled] = useState<any[]>([])
  const [review, setReview] = useState<any[]>([])
  const [done, setDone] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [timeZone, setTimeZone] = useState('America/New_York')
  const [today, setToday] = useState('')
  const [weekStart, setWeekStart] = useState('')
  const [tab, setTab] = useState<'upcoming' | 'done'>('upcoming')

  useEffect(() => {
    async function load() {
      const res = await fetch('/api/jobs/board')
      const data = res.ok ? await res.json() : null
      if (!data) {
        setLoading(false)
        return
      }
      setTimeZone(data.timeZone)
      setToday(data.today)
      setWeekStart(data.weekStart)
      const merged = [...(data.needsDate || []), ...(data.overdue || []), ...(data.week || [])]
      setScheduled(merged.filter((job, index) => merged.findIndex((row) => row.id === job.id) === index))
      setReview(data.review || [])
      setDone(data.done || [])
      setLoading(false)
    }
    load().catch(() => setLoading(false))
  }, [])

  async function loadWeek(nextStart: string) {
    setWeekStart(nextStart)
    const res = await fetch(`/api/jobs/board?weekStart=${nextStart}`)
    const data = res.ok ? await res.json() : null
    if (!data) return
    const merged = [...(data.needsDate || []), ...(data.overdue || []), ...(data.week || [])]
    setScheduled(merged.filter((job, index) => merged.findIndex((row) => row.id === job.id) === index))
  }

  const weekEnd = weekStart ? addDaysKey(weekStart, 6) : ''
  const groups = useMemo(() => groupScheduledJobs(scheduled, timeZone, today || '1970-01-01', weekStart || undefined, weekEnd || undefined), [scheduled, timeZone, today, weekStart, weekEnd])
  const days = useMemo(() => weekStart ? Array.from({ length: 7 }, (_, index) => addDaysKey(weekStart, index)) : [], [weekStart])

  if (loading) return <div className="sv-page sv-muted">Loading…</div>

  return (
    <div className="sv-page space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="sv-title">Jobs</h1>
        <Link href="/dashboard/jobs/schedule" className="sv-btn sv-btn-primary">Schedule a job</Link>
      </div>
      <Link href="/dashboard/jobs/new" className="text-sm underline">Mark a job done now</Link>

      {review.length > 0 && (
        <section className="space-y-2 pt-2">
          <h2 className="font-semibold">Needs review</h2>
          {review.map((job) => (
            <Link key={job.id} href={`/dashboard/jobs/${job.id}`} className="sv-card flex justify-between">
              <span>{job.customers?.full_name || job.customers?.name}</span>
              <span>Needs review · ${Number(job.amount || 0).toFixed(2)}</span>
            </Link>
          ))}
        </section>
      )}

      <div className="flex gap-2">
        <button className={`sv-btn ${tab === 'upcoming' ? 'sv-btn-primary' : 'sv-btn-secondary'}`} onClick={() => setTab('upcoming')}>Upcoming</button>
        <button className={`sv-btn ${tab === 'done' ? 'sv-btn-primary' : 'sv-btn-secondary'}`} onClick={() => setTab('done')}>Done</button>
      </div>

      {tab === 'upcoming' && (
        <>
          {groups.needsDate.length > 0 && (
            <section className="space-y-2">
              <h2 className="font-semibold">Needs a date</h2>
              {groups.needsDate.map((job) => (
                <Link key={job.id} href={`/dashboard/jobs/${job.id}`} className="sv-card block">
                  <p className="font-semibold">{job.customers?.full_name || job.customers?.name}</p>
                  <p className="sv-muted text-sm">{(job.job_services || []).map((line: any) => line.name).join(', ') || 'Visit'}</p>
                </Link>
              ))}
            </section>
          )}
          {groups.overdue.length > 0 && (
            <section className="space-y-2">
              <h2 className="font-semibold">Overdue</h2>
              {groups.overdue.map((job) => (
                <Link key={job.id} href={`/dashboard/jobs/${job.id}`} className="sv-card block">
                  <p className="font-semibold">{formatBusinessTime(job.scheduled_for, timeZone)} · {job.customers?.full_name || job.customers?.name}</p>
                  <p className="sv-muted text-sm">{formatBusinessDate(job.scheduled_for, timeZone)} · {(job.job_services || []).map((line: any) => line.name).join(', ') || 'Visit'}</p>
                </Link>
              ))}
            </section>
          )}
          <div className="flex items-center justify-between">
            <button className="sv-btn sv-btn-secondary text-3xl leading-none px-4" aria-label="Previous week" onClick={() => loadWeek(addDaysKey(weekStart, -7))}>‹</button>
            <p className="text-sm font-semibold">{weekRangeLabel(weekStart, addDaysKey(weekStart, 6))}</p>
            <button className="sv-btn sv-btn-secondary text-3xl leading-none px-4" aria-label="Next week" onClick={() => loadWeek(addDaysKey(weekStart, 7))}>›</button>
          </div>
          {days.map((day) => {
            const rows = groups.dated.filter((job) => job.scheduled_for && zonedDateKey(job.scheduled_for, timeZone) === day)
            if (rows.length === 0) return null
            return (
              <section key={day} className="space-y-2">
                <h2 className="font-semibold">{dayHeading(day, today)}</h2>
                {rows.map((job) => (
                  <Link key={job.id} href={`/dashboard/jobs/${job.id}`} className="sv-card block">
                    <p className="font-semibold">{formatBusinessTime(job.scheduled_for, timeZone)} · {job.customers?.full_name || job.customers?.name}</p>
                    <p className="sv-muted text-sm">{(job.job_services || []).map((line: any) => line.name).join(', ') || 'Visit'}{job.assigned_to ? ` · ${job.assigned_to}` : ''}</p>
                  </Link>
                ))}
              </section>
            )
          })}
        </>
      )}

      {tab === 'done' && (
        <section className="space-y-2">
          {done.length === 0 && <p className="sv-empty">No finished jobs yet.</p>}
          {done.map((job) => (
            <Link key={job.id} href={`/dashboard/jobs/${job.id}`} className="sv-card flex justify-between gap-3">
              <span>{job.customers?.full_name || job.customers?.name}</span>
              <span className="text-right">
                <span className="block font-semibold">${Number(job.amount || 0).toFixed(2)}</span>
                <span className="sv-muted text-sm">{collectionLabel(job)}</span>
              </span>
            </Link>
          ))}
        </section>
      )}
    </div>
  )
}
