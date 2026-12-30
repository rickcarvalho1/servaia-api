'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function NewCustomerPage() {
  const supabase = createClient()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [address, setAddress] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('card')
  const [services, setServices] = useState<any[]>([])
  const [serviceId, setServiceId] = useState('')
  const [price, setPrice] = useState('')
  const [more, setMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [saving, setSaving] = useState(false)
  const [firstRun, setFirstRun] = useState(false)

  useEffect(() => {
    setFirstRun(new URLSearchParams(window.location.search).get('first') === '1')
  }, [])

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase.from('team_members').select('service_companies(id)').eq('user_id', user.id).single()
      const bizId = (member?.service_companies as any)?.id
      const { data } = await supabase.from('services').select('id, name, default_price').eq('business_id', bizId).eq('active', true).order('sort_order')
      setServices(data || [])
      if (data?.[0]) {
        setServiceId(data[0].id)
        setPrice(String(data[0].default_price))
      }
    }
    load()
  }, [])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    const res = await fetch('/api/customers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        full_name: name,
        phone,
        email: email || null,
        address: address || null,
        payment_method: paymentMethod,
        services: serviceId ? [{ serviceId, price }] : [],
      }),
    })
    const data = await res.json()
    setSaving(false)
    if (!res.ok) setError(data.error || 'Could not add that customer.')
    else setDone(true)
  }

  if (done) {
    return (
      <div className="sv-page space-y-4">
        <h1 className="sv-title">Customer added</h1>
        <Link href={firstRun ? '/dashboard' : '/dashboard/customers'} className="sv-btn sv-btn-primary">{firstRun ? 'Go to Home' : 'Back to customers'}</Link>
      </div>
    )
  }

  return (
    <div className="sv-page space-y-4">
      <Link href={firstRun ? '/dashboard' : '/dashboard/customers'} className="text-sm sv-muted">{firstRun ? 'Home' : 'Customers'}</Link>
      <h1 className="sv-title">{firstRun ? 'Add your first customer' : 'Add customer'}</h1>
      <p className="sv-muted text-sm">Name and phone are enough to start. You can skip this and add a customer later.</p>
      {firstRun && <Link href="/dashboard" className="sv-btn sv-btn-secondary w-full">Skip for now</Link>}
      <form onSubmit={save} className="sv-card space-y-3">
        <label className="block text-sm">Name
          <input className="sv-input mt-1" value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label className="block text-sm">Phone
          <input className="sv-input mt-1" value={phone} onChange={(e) => setPhone(e.target.value)} required />
        </label>
        <button type="button" className="text-sm underline" onClick={() => setMore(true)}>Add address, email, payment, and price</button>
        {more && (
          <>
            <label className="block text-sm">Email
              <input className="sv-input mt-1" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="block text-sm">Address
              <input className="sv-input mt-1" value={address} onChange={(e) => setAddress(e.target.value)} />
            </label>
            <label className="block text-sm">Payment
              <select className="sv-input mt-1" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                <option value="card">Card</option>
                <option value="cash_check">Cash or check</option>
                <option value="invoice">Invoice</option>
              </select>
            </label>
            <label className="block text-sm">Usual service
              <select className="sv-input mt-1" value={serviceId} onChange={(e) => {
                const next = services.find((service) => service.id === e.target.value)
                setServiceId(e.target.value)
                if (next) setPrice(String(next.default_price))
              }}>
                {services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
              </select>
            </label>
            <label className="block text-sm">Their price
              <input className="sv-input mt-1" value={price} onChange={(e) => setPrice(e.target.value)} />
            </label>
          </>
        )}
        {error && <p className="sv-error">{error}</p>}
        <button className="sv-btn sv-btn-primary w-full" disabled={saving}>{saving ? 'Saving…' : 'Add customer'}</button>
      </form>
    </div>
  )
}
