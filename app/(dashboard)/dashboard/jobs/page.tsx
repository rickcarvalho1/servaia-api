'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { collectionLabel } from '@/lib/offline-payments'
import { formatBusinessDate, resolveTimeZone } from '@/lib/timezone'

export default function JobsPage() {
  const supabase = createClient()
  const [jobs, setJobs] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [timeZone, setTimeZone] = useState('America/New_York')

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase.from('team_members').select('service_companies(id, timezone)').eq('user_id', user.id).single()
      const company = member?.service_companies as any
      setTimeZone(resolveTimeZone(company?.timezone))
      const { data } = await supabase
        .from('payments')
        .select('id, amount, amount_received, payment_status, job_status, completed_at, scheduled_for, paid_method, customers(full_name, name), job_services(name, price_charged)')
        .eq('business_id', company.id)
        .order('created_at', { ascending: false })
        .limit(100)
      setJobs(data || [])
      setLoading(false)
    }
    load()
  }, [])

  if (loading) return <div className="sv-page sv-muted">Loading…</div>

  const upcoming = jobs.filter((job) => job.job_status === 'scheduled')
  const review = jobs.filter((job) => job.payment_status === 'needs_review')
  const done = jobs.filter((job) => job.job_status === 'completed' && job.payment_status !== 'needs_review')

  return (
    <div className="sv-page space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="sv-title">Jobs</h1>
        <Link href="/dashboard/jobs/schedule" className="sv-btn sv-btn-primary">Schedule a job</Link>
      </div>
      <Link href="/dashboard/jobs/new" className="text-sm underline">Mark a job done now</Link>
      <section className="space-y-2">
        <h2 className="font-semibold">Coming up</h2>
        {upcoming.length === 0 && <p className="sv-empty">No upcoming jobs.</p>}
        {upcoming.map((job) => (
          <Link key={job.id} href={`/dashboard/jobs/${job.id}`} className="sv-card flex justify-between">
            <span>{job.customers?.full_name || job.customers?.name}</span>
            <span>{job.scheduled_for ? formatBusinessDate(job.scheduled_for, timeZone) : ''}</span>
          </Link>
        ))}
      </section>
      {review.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Needs review</h2>
          {review.map((job) => (
            <Link key={job.id} href={`/dashboard/jobs/${job.id}`} className="sv-card flex justify-between">
              <span>{job.customers?.full_name || job.customers?.name}</span>
              <span>Needs review · ${Number(job.amount || 0).toFixed(2)}</span>
            </Link>
          ))}
        </section>
      )}
      <section className="space-y-2">
        <h2 className="font-semibold">Done</h2>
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
    </div>
  )
}
