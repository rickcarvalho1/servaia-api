'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import CustomerPick, { ServicePick, customerName } from '@/components/ui/CustomerPick'

export default function NewJobPage() {
  const supabase = createClient()
  const [customers, setCustomers] = useState<any[]>([])
  const [services, setServices] = useState<any[]>([])
  const [selectedCustomer, setSelectedCustomer] = useState<any>(null)
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [prices, setPrices] = useState<Record<string, number>>({})
  const [crewMember, setCrewMember] = useState('')
  const [notes, setNotes] = useState('')
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [charging, setCharging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<any>(null)
  const chargeKeyRef = useRef<string | null>(null)

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase
        .from('team_members')
        .select('full_name, service_companies(id)')
        .eq('user_id', user.id)
        .single()
      if (!member) return
      const bizId = (member.service_companies as any).id
      setCrewMember(member.full_name)
      const [{ data: custs }, { data: svcs }] = await Promise.all([
        supabase.from('customers').select('*').eq('business_id', bizId).order('full_name'),
        supabase.from('services').select('*').eq('business_id', bizId).eq('active', true).order('sort_order'),
      ])
      setCustomers(custs || [])
      setServices(svcs || [])
      setLoading(false)
    }
    load()
  }, [])

  async function chooseCustomer(next: any) {
    setSelectedCustomer(next)
    setPicked({})
    const res = await fetch(`/api/pricing?customerId=${next.id}`)
    const data = await res.json()
    const map: Record<string, number> = {}
    for (const row of data.prices || []) map[row.serviceId] = Number(row.price)
    setPrices(map)
  }

  const lines = services.filter((service) => picked[service.id]).map((service) => ({
    serviceId: service.id,
    name: service.name,
    price: String(prices[service.id] ?? service.default_price ?? 0),
  }))
  const isManualPayment = selectedCustomer?.payment_method === 'cash_check' || selectedCustomer?.payment_method === 'invoice'
  const total = lines.reduce((sum, item) => sum + (parseFloat(item.price) || 0), 0)
  const cardActive = selectedCustomer?.card_status === 'active' || selectedCustomer?.card_status === 'authorized'
  const canCharge = isManualPayment || cardActive

  async function handleCharge() {
    if (!selectedCustomer) { setError('Choose a customer first.'); return }
    if (lines.length === 0) { setError('Choose at least one service.'); return }
    setCharging(true)
    setError(null)
    if (!chargeKeyRef.current) chargeKeyRef.current = crypto.randomUUID()
    try {
      const res = await fetch('/api/jobs/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: selectedCustomer.id,
          services: lines,
          crewMember,
          notes,
          idempotencyKey: chargeKeyRef.current,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not finish that job.')
      setSuccess(data)
      chargeKeyRef.current = null
    } catch (err: any) {
      setError(err.message)
    } finally {
      setCharging(false)
    }
  }

  if (loading) return <div className="sv-page sv-muted">Loading…</div>

  if (success) {
    return (
      <div className="sv-page space-y-4">
        <h1 className="sv-title">{isManualPayment ? 'Job done' : 'Charged'}</h1>
        <div className="sv-card space-y-2">
          <p className="text-3xl font-bold">${Number(success.amount || total).toFixed(2)}</p>
          <p>{customerName(selectedCustomer || {})}</p>
          {lines.map((item) => (
            <div key={item.serviceId} className="flex justify-between text-sm">
              <span>{item.name}</span>
              <span>${parseFloat(item.price).toFixed(2)}</span>
            </div>
          ))}
        </div>
        <button className="sv-btn sv-btn-secondary w-full" onClick={() => {
          setSuccess(null)
          setSelectedCustomer(null)
          setPicked({})
          setNotes('')
        }}>Mark another job done</button>
        <Link href="/dashboard/jobs" className="sv-btn sv-btn-primary w-full">Jobs</Link>
      </div>
    )
  }

  return (
    <div className="sv-page space-y-4">
      <Link href="/dashboard/jobs" className="text-sm sv-muted">Jobs</Link>
      <h1 className="sv-title">Mark job done</h1>
      {customers.length === 0 ? (
        <div className="sv-card space-y-3">
          <p>No customers yet.</p>
          <Link href="/dashboard/customers/new" className="sv-btn sv-btn-primary">Add a customer</Link>
        </div>
      ) : (
        <CustomerPick customers={customers} selectedId={selectedCustomer?.id} onPick={chooseCustomer} />
      )}
      {selectedCustomer && (
        <ServicePick
          services={services}
          prices={prices}
          picked={picked}
          onToggle={(service) => setPicked((prev) => ({ ...prev, [service.id]: !prev[service.id] }))}
        />
      )}
      {selectedCustomer && (
        <div className="sv-card space-y-3">
          <button type="button" className="text-sm underline" onClick={() => setMore((value) => !value)}>
            Crew and notes
          </button>
          {more && (
            <>
              <label className="block text-sm">Crew
                <input className="sv-input mt-1" value={crewMember} onChange={(e) => setCrewMember(e.target.value)} />
              </label>
              <label className="block text-sm">Notes
                <textarea className="sv-input mt-1 py-3" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </label>
            </>
          )}
        </div>
      )}
      {!canCharge && selectedCustomer && (
        <p className="sv-error">This customer has no card on file. Send a card link from the customer page first.</p>
      )}
      {error && <p className="sv-error">{error}</p>}
      {selectedCustomer && (
        <div className="sv-action space-y-2">
          <div className="flex justify-between font-semibold">
            <span>Total</span>
            <span>${total.toFixed(2)}</span>
          </div>
          <button className="sv-btn sv-btn-primary w-full" disabled={charging || total === 0 || !canCharge} onClick={handleCharge}>
            {charging ? 'Working…' : isManualPayment ? `Mark done · $${total.toFixed(2)}` : `Charge $${total.toFixed(2)}`}
          </button>
        </div>
      )}
    </div>
  )
}
