'use client'

import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import CustomerPick, { ServicePick } from '@/components/ui/CustomerPick'

function ScheduleJobForm() {
  const router = useRouter()
  const params = useSearchParams()
  const supabase = createClient()
  const [customers, setCustomers] = useState<any[]>([])
  const [services, setServices] = useState<any[]>([])
  const [customer, setCustomer] = useState<any>(null)
  const [prices, setPrices] = useState<Record<string, number>>({})
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [day, setDay] = useState('')
  const [time, setTime] = useState('08:00')
  const [repeat, setRepeat] = useState(params.get('repeat') || 'never')
  const [customDays, setCustomDays] = useState('10')
  const [endDate, setEndDate] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const jobId = params.get('jobId')
  const quoteId = params.get('quoteId')

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase.from('team_members').select('service_companies(id)').eq('user_id', user.id).single()
      const bizId = (member?.service_companies as any)?.id
      const [{ data: custs }, { data: svcs }] = await Promise.all([
        supabase.from('customers').select('id, full_name, name').eq('business_id', bizId).order('full_name'),
        supabase.from('services').select('id, name, default_price').eq('business_id', bizId).eq('active', true).order('sort_order'),
      ])
      setCustomers(custs || [])
      setServices(svcs || [])
      const zone = await fetch('/api/timezone').then((res) => res.ok ? res.json() : null)
      if (zone?.today) setDay(zone.today)
      const presetCustomer = params.get('customerId')
      if (presetCustomer && custs) {
        const found = custs.find((row: any) => row.id === presetCustomer)
        if (found) await chooseCustomer(found, svcs || [])
      }
      if (jobId) {
        const { data: job } = await supabase.from('payments').select('customer_id, scheduled_for, job_services(service_id, name, price_charged)').eq('id', jobId).maybeSingle()
        if (job?.customer_id && custs) {
          const found = custs.find((row: any) => row.id === job.customer_id)
          if (found) await chooseCustomer(found, svcs || [], job.job_services || [])
        }
      }
    }
    load()
  }, [])

  async function chooseCustomer(next: any, serviceRows = services, presetLines: any[] = []) {
    setCustomer(next)
    const res = await fetch(`/api/pricing?customerId=${next.id}`)
    const data = await res.json()
    const map: Record<string, number> = {}
    for (const row of data.prices || []) map[row.serviceId] = Number(row.price)
    for (const line of presetLines) {
      if (line.service_id) map[line.service_id] = Number(line.price_charged)
    }
    setPrices(map)
    const nextPicked: Record<string, boolean> = {}
    for (const line of presetLines) {
      const match = serviceRows.find((service) => service.id === line.service_id || service.name === line.name)
      if (match) nextPicked[match.id] = true
    }
    setPicked(nextPicked)
  }

  async function save(confirmBoth = false) {
    const lines = services.filter((service) => picked[service.id]).map((service) => ({
      serviceId: service.id,
      name: service.name,
      price: prices[service.id] ?? service.default_price,
    }))
    if (!customer || !lines.length || !day) {
      setError('Choose a customer, a service, and a day.')
      return
    }
    setSaving(true)
    setError(null)
    const res = await fetch('/api/jobs/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerId: customer.id,
        services: lines,
        day,
        time,
        repeat,
        customDays: Number(customDays),
        endDate: endDate || null,
        jobId,
        quoteId,
        confirmBoth,
      }),
    })
    const data = await res.json()
    setSaving(false)
    if (res.status === 409 && data.needsConfirm) {
      if (window.confirm(data.error)) return save(true)
      setError(data.error)
      return
    }
    if (!res.ok) setError(data.error || 'Could not schedule that job.')
    else router.push('/dashboard/jobs')
  }

  return (
    <div className="sv-page space-y-4">
      <Link href="/dashboard/jobs" className="text-sm sv-muted">Jobs</Link>
      <h1 className="sv-title">Schedule a job</h1>
      <CustomerPick customers={customers} selectedId={customer?.id} onPick={(next) => chooseCustomer(next)} />
      {customer && (
        <ServicePick
          services={services}
          prices={prices}
          picked={picked}
          onToggle={(service) => setPicked((prev) => ({ ...prev, [service.id]: !prev[service.id] }))}
        />
      )}
      {customer && (
        <div className="sv-card space-y-3">
          <label className="block text-sm">Day
            <input className="sv-input mt-1" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          </label>
          <label className="block text-sm">Time
            <input className="sv-input mt-1" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
          <label className="block text-sm">Repeat
            <select className="sv-input mt-1" value={repeat} onChange={(e) => setRepeat(e.target.value)}>
              <option value="never">Never</option>
              <option value="weekly">Weekly</option>
              <option value="every_2_weeks">Every 2 weeks</option>
              <option value="every_4_weeks">Every 4 weeks</option>
              <option value="monthly">Monthly</option>
              <option value="custom">Custom days</option>
            </select>
          </label>
          {repeat === 'custom' && (
            <label className="block text-sm">Every how many days
              <input className="sv-input mt-1" value={customDays} onChange={(e) => setCustomDays(e.target.value)} />
            </label>
          )}
          {repeat !== 'never' && (
            <label className="block text-sm">End date <span className="sv-muted">optional</span>
              <input className="sv-input mt-1" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </label>
          )}
        </div>
      )}
      {error && <p className="sv-error">{error}</p>}
      <div className="sv-action">
        <button className="sv-btn sv-btn-primary w-full" disabled={saving} onClick={() => save()}>{saving ? 'Saving…' : 'Schedule job'}</button>
      </div>
    </div>
  )
}

export default function ScheduleJobPage() {
  return <Suspense fallback={<div className="sv-page sv-muted">Loading…</div>}><ScheduleJobForm /></Suspense>
}
