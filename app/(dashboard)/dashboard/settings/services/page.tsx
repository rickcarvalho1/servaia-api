'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function ServicesSettingsPage() {
  const supabase = createClient()
  const [businessId, setBusinessId] = useState('')
  const [services, setServices] = useState<any[]>([])
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase.from('team_members').select('service_companies(id)').eq('user_id', user.id).single()
      const id = (member?.service_companies as any)?.id
      setBusinessId(id)
      const { data } = await supabase.from('services').select('*').eq('business_id', id).order('sort_order')
      setServices(data || [])
    }
    load()
  }, [])

  async function save() {
    for (const service of services) {
      await supabase.from('services').update({ name: service.name, default_price: Number(service.default_price) }).eq('id', service.id)
    }
    setSaved(true)
  }

  return (
    <div className="sv-page space-y-4">
      <Link href="/dashboard/settings" className="text-sm sv-muted">Settings</Link>
      <h1 className="sv-title">Services and prices</h1>
      <div className="sv-card space-y-3">
        {services.map((service, index) => (
          <div key={service.id} className="grid grid-cols-2 gap-2">
            <label className="text-sm">Service
              <input className="sv-input mt-1" value={service.name} onChange={(e) => setServices((prev) => prev.map((row, i) => i === index ? { ...row, name: e.target.value } : row))} />
            </label>
            <label className="text-sm">Price
              <input className="sv-input mt-1" value={service.default_price} onChange={(e) => setServices((prev) => prev.map((row, i) => i === index ? { ...row, default_price: e.target.value } : row))} />
            </label>
          </div>
        ))}
        <button className="sv-btn sv-btn-primary w-full" onClick={save}>Save prices</button>
        {saved && <p>Saved.</p>}
      </div>
      <Link href="/dashboard/settings/raise-prices" className="sv-btn sv-btn-secondary w-full">Raise prices</Link>
    </div>
  )
}
