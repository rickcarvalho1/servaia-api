'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function ScheduleJobPage() {
  const router = useRouter()
  const supabase = createClient()
  const [customers, setCustomers] = useState<any[]>([])
  const [services, setServices] = useState<any[]>([])
  const [customer, setCustomer] = useState<any>(null)
  const [prices, setPrices] = useState<Record<string, number>>({})
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [day, setDay] = useState('')
  const [time, setTime] = useState('08:00')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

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
    }
    load()
  }, [])

  async function chooseCustomer(next: any) {
    setCustomer(next)
    const res = await fetch(`/api/pricing?customerId=${next.id}`)
    const data = await res.json()
    const map: Record<string, number> = {}
    for (const row of data.prices || []) map[row.serviceId] = Number(row.price)
    setPrices(map)
    setPicked({})
  }

  async function save() {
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
        scheduledFor: `${day}T${time}:00`,
      }),
    })
    const data = await res.json()
    setSaving(false)
    if (!res.ok) setError(data.error || 'Could not schedule that job.')
    else router.push('/dashboard/jobs')
  }

  return (
    <div className="sv-page space-y-4">
      <Link href="/dashboard/jobs" className="text-sm sv-muted">Jobs</Link>
      <h1 className="sv-title">Schedule a job</h1>
      <div className="sv-card space-y-2">
        <p className="font-semibold">Customer</p>
        {customers.map((row) => (
          <button key={row.id} className={`sv-btn w-full ${customer?.id === row.id ? 'sv-btn-primary' : 'sv-btn-secondary'}`} onClick={() => chooseCustomer(row)}>
            {row.full_name || row.name}
          </button>
        ))}
      </div>
      {customer && (
        <div className="sv-card space-y-2">
          <p className="font-semibold">Service</p>
          {services.map((service) => {
            const price = prices[service.id] ?? service.default_price
            return (
              <button key={service.id} className={`sv-btn w-full ${picked[service.id] ? 'sv-btn-primary' : 'sv-btn-secondary'}`} onClick={() => setPicked((prev) => ({ ...prev, [service.id]: !prev[service.id] }))}>
                {service.name} · ${Number(price).toFixed(2)}
              </button>
            )
          })}
        </div>
      )}
      {customer && (
        <div className="sv-card space-y-3">
          <label className="block text-sm">Day
            <input className="sv-input mt-1" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          </label>
          <label className="block text-sm">Time
            <input className="sv-input mt-1" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
        </div>
      )}
      {error && <p className="sv-error">{error}</p>}
      <button className="sv-btn sv-btn-primary w-full" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Schedule job'}</button>
    </div>
  )
}
