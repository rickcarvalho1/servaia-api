'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function ServicesSettingsPage() {
  const supabase = createClient()
  const [businessId, setBusinessId] = useState('')
  const [services, setServices] = useState<any[]>([])
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [unit, setUnit] = useState('job')
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { data: member } = await supabase.from('team_members').select('service_companies(id)').eq('user_id', user.id).single()
    const id = (member?.service_companies as any)?.id
    setBusinessId(id)
    const { data } = await supabase.from('services').select('*').eq('business_id', id).eq('active', true).order('sort_order')
    setServices(data || [])
  }

  useEffect(() => { load() }, [])

  async function save() {
    setError(null)
    for (const service of services) {
      const res = await fetch('/api/services', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: service.id, name: service.name, price: service.default_price, unit: service.unit }),
      })
      if (!res.ok) {
        const data = await res.json()
        setError(data.error || 'Could not save services')
        return
      }
    }
    setSaved(true)
  }

  async function addService() {
    setError(null)
    const res = await fetch('/api/services', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, price, unit, sort_order: services.length }),
    })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'Could not add that service')
      return
    }
    setName('')
    setPrice('')
    setUnit('job')
    setSaved(false)
    if (data.service) setServices((current) => [...current, data.service])
  }

  async function removeService(id: string) {
    setError(null)
    const res = await fetch('/api/services', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    })
    if (!res.ok) {
      const data = await res.json()
      setError(data.error || 'Could not remove that service')
      return
    }
    setServices((current) => current.filter((service) => service.id !== id))
  }

  return (
    <div className="sv-page space-y-4">
      <Link href="/dashboard/settings" className="text-sm sv-muted">Settings</Link>
      <h1 className="sv-title">Services and prices</h1>
      <p className="sv-muted text-sm">Add, rename, reprice, or remove a service. Customer-specific prices can be set on each customer.</p>
      <div className="sv-card space-y-4">
        {services.map((service, index) => (
          <div key={service.id} className="space-y-2 border-t border-[var(--line)] pt-3 first:border-0 first:pt-0">
            <label className="text-sm">Service
              <input className="sv-input mt-1" value={service.name} onChange={(e) => setServices((prev) => prev.map((row, i) => i === index ? { ...row, name: e.target.value } : row))} />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-sm">Price
                <input className="sv-input mt-1" value={service.default_price} onChange={(e) => setServices((prev) => prev.map((row, i) => i === index ? { ...row, default_price: e.target.value } : row))} />
              </label>
              <label className="text-sm">Unit
                <input className="sv-input mt-1" value={service.unit || 'job'} onChange={(e) => setServices((prev) => prev.map((row, i) => i === index ? { ...row, unit: e.target.value } : row))} />
              </label>
            </div>
            <button type="button" className="text-sm underline" onClick={() => removeService(service.id)}>Remove</button>
          </div>
        ))}
        <button className="sv-btn sv-btn-primary w-full" onClick={save}>Save</button>
        {saved && <p>Saved.</p>}
        {error && <p className="sv-error">{error}</p>}
      </div>
      <div className="sv-card space-y-3">
        <h2 className="font-semibold">Add a service</h2>
        <input className="sv-input" placeholder="Service name" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="grid grid-cols-2 gap-2">
          <input className="sv-input" placeholder="Price" value={price} onChange={(e) => setPrice(e.target.value)} />
          <input className="sv-input" placeholder="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} />
        </div>
        <button className="sv-btn sv-btn-secondary w-full" onClick={addService}>Add a service</button>
      </div>
      <Link href="/dashboard/settings/raise-prices" className="sv-btn sv-btn-secondary w-full">Raise prices</Link>
    </div>
  )
}
