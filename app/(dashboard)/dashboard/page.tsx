'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { collectedAmount } from '@/lib/offline-payments'
import ReferralCard from '@/components/ui/ReferralCard'
import { formatBusinessTime } from '@/lib/timezone'

type CheckItem = { id: string; title: string; href: string; done: boolean }

export default function HomePage() {
  const supabase = createClient()
  const [loading, setLoading] = useState(true)
  const [todayJobs, setTodayJobs] = useState<any[]>([])
  const [made, setMade] = useState(0)
  const [needs, setNeeds] = useState<string[]>([])
  const [checklist, setChecklist] = useState<CheckItem[]>([])
  const [showChecklist, setShowChecklist] = useState(false)
  const [businessId, setBusinessId] = useState('')
  const [activity, setActivity] = useState<any[]>([])
  const [timeZone, setTimeZone] = useState('America/New_York')

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase.from('team_members').select('service_companies(id, stripe_connect_status, stripe_account_id, timezone, onboarding_dismissed)').eq('user_id', user.id).single()
      const company = member?.service_companies as any
      if (!company?.id) return
      setBusinessId(company.id)
      const { resolveTimeZone, todayKey, monthKey, zonedDateKey, zonedDayRange } = await import('@/lib/timezone')
      const timeZone = resolveTimeZone(company.timezone, Intl.DateTimeFormat().resolvedOptions().timeZone)
      setTimeZone(timeZone)
      const today = todayKey(timeZone)
      const todayRange = zonedDayRange(today, timeZone)
      const [{ data: jobs }, { data: customers }, { data: scheduled }, { data: done }, { data: notes }] = await Promise.all([
        supabase.from('payments').select('id, amount, amount_received, payment_status, job_status, scheduled_for, customers(full_name), job_services(name)').eq('business_id', company.id).eq('job_status', 'scheduled').gte('scheduled_for', todayRange.start).lt('scheduled_for', todayRange.end),
        supabase.from('customers').select('id, card_status, payment_method').eq('business_id', company.id),
        supabase.from('payments').select('id').eq('business_id', company.id).eq('job_status', 'scheduled').limit(1),
        supabase.from('payments').select('id, amount, amount_received, payment_status, completed_at').eq('business_id', company.id).eq('job_status', 'completed'),
        supabase.from('owner_activity').select('id, kind, label, amount, created_at').eq('business_id', company.id).eq('kind', 'paid').order('created_at', { ascending: false }).limit(8),
      ])
      setActivity(notes || [])
      setTodayJobs(jobs || [])
      const month = monthKey(timeZone)
      const reportRes = await fetch('/api/reports?period=month')
      if (reportRes.ok) {
        const report = await reportRes.json()
        setMade(Number(report.sales?.netSales || 0))
      } else {
        setMade((done || []).filter((row: any) => row.completed_at && zonedDateKey(row.completed_at, timeZone).startsWith(month)).reduce((sum: number, row: any) => sum + collectedAmount(row), 0))
      }
      const unpaid = (done || []).filter((row: any) => ['unpaid', 'partial', 'needs_review'].includes(row.payment_status))
      setNeeds(unpaid.length ? [`${unpaid.length} job${unpaid.length === 1 ? '' : 's'} still unpaid`] : [])

      const items: CheckItem[] = [
        { id: 'payouts', title: 'Connect payouts', href: '/dashboard/settings/stripe-connect?first=1', done: company.stripe_connect_status === 'active' && Boolean(company.stripe_account_id) },
        { id: 'customer', title: 'Add a customer', href: '/dashboard/customers/new', done: (customers || []).length > 0 },
        { id: 'job', title: 'Schedule first job', href: '/dashboard/jobs/schedule', done: (scheduled || []).length > 0 || (done || []).length > 0 },
      ]
      setChecklist(items)
      const dismissed = Boolean(company.onboarding_dismissed) || localStorage.getItem(`servaia_checklist_${company.id}`) === '1'
      setShowChecklist(!dismissed && items.some((item) => !item.done))
      if (typeof window !== 'undefined') sessionStorage.removeItem('servaia_first_run')
      setLoading(false)
    }
    load()
    const timer = setInterval(load, 4000)
    return () => clearInterval(timer)
  }, [])

  async function dismissChecklist() {
    setShowChecklist(false)
    if (businessId) localStorage.setItem(`servaia_checklist_${businessId}`, '1')
    if (businessId) await supabase.from('service_companies').update({ onboarding_dismissed: true }).eq('id', businessId)
  }

  if (loading) return <div className="sv-page sv-muted">Loading…</div>

  return (
    <div className="sv-page space-y-6">
      <h1 className="sv-title">Home</h1>
      {showChecklist && (
        <div className="sv-card space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold">Get started</h2>
            <button type="button" className="text-sm underline" onClick={dismissChecklist}>Dismiss</button>
          </div>
          {checklist.map((item) => (
            <Link key={item.id} href={item.href} className="flex items-center justify-between py-2 border-t border-[var(--line)]">
              <span>{item.title}</span>
              <span className="sv-muted text-sm">{item.done ? 'Done' : 'Not done'}</span>
            </Link>
          ))}
        </div>
      )}
      <ReferralCard />
      <div className="sv-card">
        <p className="sv-muted text-sm">Net sales this month</p>
        <p className="text-4xl font-bold mt-1">${made.toFixed(2)}</p>
      </div>
      <div className="sv-card space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Today</h2>
          <Link href="/dashboard/jobs/schedule" className="text-sm font-semibold text-[var(--accent)]">Schedule</Link>
        </div>
        {todayJobs.length === 0 ? <p className="sv-empty">No jobs today.</p> : todayJobs.map((job) => (
          <Link key={job.id} href={`/dashboard/jobs/${job.id}`} className="flex justify-between py-3 border-t border-[var(--line)]">
            <span>{job.scheduled_for ? `${formatBusinessTime(job.scheduled_for, timeZone)} · ` : ''}{job.customers?.full_name || 'Customer'}</span>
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
