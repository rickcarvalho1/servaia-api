'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { collectedAmount } from '@/lib/offline-payments'

type Step = { id: string; title: string; href: string; cta: string }

export default function HomePage() {
  const supabase = createClient()
  const [loading, setLoading] = useState(true)
  const [todayJobs, setTodayJobs] = useState<any[]>([])
  const [made, setMade] = useState(0)
  const [needs, setNeeds] = useState<string[]>([])
  const [step, setStep] = useState<Step | null>(null)
  const [activity, setActivity] = useState<any[]>([])

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase.from('team_members').select('service_companies(id, stripe_connect_status, timezone)').eq('user_id', user.id).single()
      const company = member?.service_companies as any
      if (!company?.id) return
      const { resolveTimeZone, todayKey, monthKey, zonedDateKey } = await import('@/lib/timezone')
      const timeZone = resolveTimeZone(company.timezone, Intl.DateTimeFormat().resolvedOptions().timeZone)
      const today = todayKey(timeZone)
      const [{ data: jobs }, { data: customers }, { data: cards }, { data: done }, { data: notes }] = await Promise.all([
        supabase.from('payments').select('id, amount, amount_received, payment_status, job_status, scheduled_for, customers(full_name), job_services(name)').eq('business_id', company.id).eq('job_status', 'scheduled').gte('scheduled_for', `${today}T00:00:00`).lte('scheduled_for', `${today}T23:59:59`),
        supabase.from('customers').select('id, card_status, payment_method').eq('business_id', company.id),
        supabase.from('customers').select('id').eq('business_id', company.id).in('card_status', ['active', 'authorized']).limit(1),
        supabase.from('payments').select('id, amount, amount_received, payment_status, completed_at').eq('business_id', company.id).eq('job_status', 'completed'),
        supabase.from('owner_activity').select('id, label, amount, created_at').eq('business_id', company.id).order('created_at', { ascending: false }).limit(8),
      ])
      setActivity(notes || [])
      setTodayJobs(jobs || [])
      const month = monthKey(timeZone)
      const reportRes = await fetch('/api/reports?period=month')
      if (reportRes.ok) {
        const report = await reportRes.json()
        setMade(Number(report.sales?.afterFees || 0))
      } else {
        setMade((done || []).filter((row: any) => row.completed_at && zonedDateKey(row.completed_at, timeZone).startsWith(month)).reduce((sum: number, row: any) => sum + collectedAmount(row), 0))
      }
      const unpaid = (done || []).filter((row: any) => ['unpaid', 'partial', 'needs_review'].includes(row.payment_status))
      setNeeds(unpaid.length ? [`${unpaid.length} job${unpaid.length === 1 ? '' : 's'} still unpaid`] : [])

      if (company.stripe_connect_status !== 'active') {
        setStep({ id: 'payouts', title: 'Connect payouts so you can get paid.', href: '/dashboard/settings/stripe-connect', cta: 'Connect payouts' })
      } else if (!(customers || []).length) {
        setStep({ id: 'customer', title: 'Add a customer and set their price.', href: '/dashboard/customers/new', cta: 'Add customer' })
      } else if (!(cards || []).length && (customers || []).some((c: any) => c.payment_method === 'card')) {
        setStep({ id: 'card', title: 'Get a card saved for your customer.', href: '/dashboard/customers', cta: 'Save a card' })
      } else if (!(done || []).length) {
        setStep({ id: 'job', title: 'Do the first job.', href: '/dashboard/jobs/new', cta: 'Mark job done' })
      } else {
        setStep(null)
      }
      setLoading(false)
    }
    load()
    const timer = setInterval(load, 4000)
    return () => clearInterval(timer)
  }, [])

  if (loading) return <div className="sv-page sv-muted">Loading…</div>

  return (
    <div className="sv-page space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="sv-title">Home</h1>
        <Link href="/dashboard/settings" className="lg:hidden sv-btn sv-btn-secondary" aria-label="Settings">⚙</Link>
      </div>
      {step && (
        <div className="sv-card space-y-3">
          <p className="text-lg font-semibold">{step.title}</p>
          <Link href={step.href} className="sv-btn sv-btn-primary">{step.cta}</Link>
        </div>
      )}
      <div className="sv-card">
        <p className="sv-muted text-sm">Net this month</p>
        <p className="sv-muted text-xs">Collected minus refunds minus Servaia fees kept</p>
        <p className="text-4xl font-bold mt-1">${made.toFixed(2)}</p>
      </div>
      <div className="sv-card space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Today</h2>
          <Link href="/dashboard/jobs/schedule" className="text-sm font-semibold text-[var(--accent)]">Schedule</Link>
        </div>
        {todayJobs.length === 0 ? <p className="sv-empty">No jobs today.</p> : todayJobs.map((job) => (
          <Link key={job.id} href={`/dashboard/jobs/${job.id}`} className="flex justify-between py-3 border-t border-[var(--line)]">
            <span>{job.customers?.full_name || 'Customer'}</span>
            <span className="font-semibold">${Number(job.amount || 0).toFixed(2)}</span>
          </Link>
        ))}
      </div>
      {activity.length > 0 && (
        <div className="sv-card space-y-2">
          <h2 className="font-semibold">Recent payments</h2>
          {activity.map((row) => (
            <div key={row.id} className="flex justify-between text-sm">
              <span>{row.label}</span>
              <span>${Number(row.amount || 0).toFixed(2)}</span>
            </div>
          ))}
        </div>
      )}
      {needs.length > 0 && (
        <div className="sv-card">
          <h2 className="font-semibold mb-2">Needs you</h2>
          {needs.map((item) => <p key={item}>{item}</p>)}
          <Link href="/dashboard/reports" className="sv-btn sv-btn-secondary mt-3">See unpaid</Link>
        </div>
      )}
    </div>
  )
}
