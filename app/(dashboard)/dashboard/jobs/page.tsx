'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { addDaysKey, formatBusinessTime, resolveTimeZone, todayKey, zonedDateKey } from '@/lib/timezone'

export default function JobsPage() {
  const supabase = createClient()
  const [jobs, setJobs] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [timeZone, setTimeZone] = useState('America/New_York')
  const [weekStart, setWeekStart] = useState('')

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase.from('team_members').select('service_companies(id, timezone)').eq('user_id', user.id).single()
      const company = member?.service_companies as any
      const zone = resolveTimeZone(company?.timezone)
      setTimeZone(zone)
      const today = todayKey(zone)
      const weekday = new Date(`${today}T12:00:00Z`).getUTCDay()
      setWeekStart(addDaysKey(today, -weekday))
      await fetch('/api/jobs/schedule', { method: 'PUT' }).catch(() => {})
      const { data } = await supabase
        .from('payments')
        .select('id, amount, payment_status, job_status, scheduled_for, assigned_to, customers(full_name, name), job_services(name)')
        .eq('business_id', company.id)
        .eq('job_status', 'scheduled')
        .order('scheduled_for', { ascending: true })
      setJobs(data || [])
      setLoading(false)
    }
    load()
  }, [])

  const days = useMemo(() => Array.from({ length: 7 }, (_, index) => addDaysKey(weekStart || todayKey(timeZone), index)), [weekStart, timeZone])

  if (loading) return <div className="sv-page sv-muted">Loading…</div>

  return (
    <div className="sv-page space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="sv-title">Jobs</h1>
        <Link href="/dashboard/jobs/schedule" className="sv-btn sv-btn-primary">Schedule a job</Link>
      </div>
      <Link href="/dashboard/jobs/new" className="text-sm underline">Mark a job done now</Link>
      <div className="flex items-center justify-between">
        <button className="sv-btn sv-btn-secondary" onClick={() => setWeekStart(addDaysKey(weekStart, -7))}>Previous</button>
        <p className="text-sm font-semibold">Week of {weekStart}</p>
        <button className="sv-btn sv-btn-secondary" onClick={() => setWeekStart(addDaysKey(weekStart, 7))}>Next</button>
      </div>
      {days.map((day) => {
        const rows = jobs
          .filter((job) => job.scheduled_for && zonedDateKey(job.scheduled_for, timeZone) === day)
          .sort((a, b) => String(a.scheduled_for).localeCompare(String(b.scheduled_for)))
        return (
          <section key={day} className="space-y-2">
            <h2 className="font-semibold">{day}</h2>
            {rows.length === 0 && <p className="sv-empty">No visits.</p>}
            {rows.map((job) => (
              <Link key={job.id} href={`/dashboard/jobs/${job.id}`} className="sv-card block">
                <p className="font-semibold">{formatBusinessTime(job.scheduled_for, timeZone)} · {job.customers?.full_name || job.customers?.name}</p>
                <p className="sv-muted text-sm">{(job.job_services || []).map((line: any) => line.name).join(', ') || 'Visit'}{job.assigned_to ? ` · ${job.assigned_to}` : ''}</p>
              </Link>
            ))}
          </section>
        )
      })}
    </div>
  )
}
