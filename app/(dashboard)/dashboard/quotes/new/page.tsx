'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import CustomerPick, { ServicePick } from '@/components/ui/CustomerPick'

type Line = { serviceId: string; description: string; quantity: string; price: string }

export default function NewQuotePage() {
  const router = useRouter()
  const supabase = createClient()
  const [customers, setCustomers] = useState<any[]>([])
  const [customer, setCustomer] = useState<any>(null)
  const [catalog, setCatalog] = useState<any[]>([])
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [prices, setPrices] = useState<Record<string, number>>({})
  const [quantities, setQuantities] = useState<Record<string, string>>({})
  const [deposit, setDeposit] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase.from('team_members').select('business_id').eq('user_id', user.id).single()
      if (!member) return
      const { data } = await supabase.from('customers').select('id, full_name, name').eq('business_id', member.business_id).order('full_name')
      setCustomers(data || [])
    }
    load()
  }, [])

  async function chooseCustomer(next: any) {
    setCustomer(next)
    setPicked({})
    const res = await fetch(`/api/pricing?customerId=${next.id}`)
    const data = await res.json()
    const rows = data.prices || []
    setCatalog(rows)
    const map: Record<string, number> = {}
    const qty: Record<string, string> = {}
    for (const row of rows) {
      map[row.serviceId] = Number(row.price)
      qty[row.serviceId] = '1'
    }
    setPrices(map)
    setQuantities(qty)
  }

  const lines: Line[] = catalog.filter((item) => picked[item.serviceId]).map((item) => ({
    serviceId: item.serviceId,
    description: item.name,
    quantity: quantities[item.serviceId] || '1',
    price: String(prices[item.serviceId] ?? item.price ?? 0),
  }))

  const total = useMemo(() => {
    return lines.reduce((sum, line) => sum + (parseFloat(line.quantity) || 0) * (parseFloat(line.price) || 0), 0)
  }, [lines])

  async function save(send: boolean) {
    if (!customer) return
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/quotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: customer.id,
          notes,
          deposit: deposit || 0,
          lineItems: lines.map((line) => ({
            description: line.description,
            quantity: parseFloat(line.quantity) || 1,
            price: parseFloat(line.price) || 0,
          })),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not save quote')
      if (send) {
        const sendRes = await fetch(`/api/quotes/${data.quote.id}/send`, { method: 'POST' })
        const sent = await sendRes.json()
        if (!sendRes.ok) throw new Error(sent.error || 'Quote saved, but the link could not be sent')
      }
      router.push(`/dashboard/quotes/${data.quote.id}`)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="sv-page space-y-4">
      <Link href="/dashboard/quotes" className="text-sm sv-muted">Quotes</Link>
      <h1 className="sv-title">New quote</h1>
      {error && <p className="sv-error">{error}</p>}
      {customers.length === 0 ? (
        <div className="sv-card space-y-3">
          <p>Add a customer first.</p>
          <Link href="/dashboard/customers/new" className="sv-btn sv-btn-primary">Add customer</Link>
        </div>
      ) : (
        <CustomerPick customers={customers} selectedId={customer?.id} onPick={chooseCustomer} />
      )}
      {customer && (
        <ServicePick
          services={catalog.map((item) => ({ id: item.serviceId, name: item.name, default_price: item.price }))}
          prices={prices}
          picked={picked}
          onToggle={(service) => setPicked((prev) => ({ ...prev, [service.id]: !prev[service.id] }))}
        />
      )}
      {customer && (
        <details className="sv-card">
          <summary className="font-semibold">Quantity, deposit, and notes</summary>
          <div className="space-y-3 mt-3">
            {lines.map((line) => (
              <label key={line.serviceId} className="block text-sm">Quantity for {line.description}
                <input className="sv-input mt-1" value={line.quantity} onChange={(e) => setQuantities((prev) => ({ ...prev, [line.serviceId]: e.target.value }))} />
              </label>
            ))}
            <label className="block text-sm">Deposit
              <input className="sv-input mt-1" value={deposit} onChange={(e) => setDeposit(e.target.value)} placeholder="0.00" />
            </label>
            <p className="sv-muted text-sm">If you set a deposit, the customer pays it when they approve. The remaining balance is charged when the job is marked done.</p>
            <label className="block text-sm">Notes
              <textarea className="sv-input mt-1 py-3" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </label>
          </div>
        </details>
      )}
      {customer && (
        <div className="sv-action space-y-2">
          <div className="flex justify-between font-semibold">
            <span>Total</span>
            <span>${total.toFixed(2)}</span>
          </div>
          <button onClick={() => save(true)} disabled={busy || total <= 0} className="sv-btn sv-btn-primary w-full">
            {busy ? 'Saving…' : 'Save and send'}
          </button>
          <button onClick={() => save(false)} disabled={busy || total <= 0} className="text-sm underline disabled:opacity-50">
            Save draft
          </button>
        </div>
      )}
    </div>
  )
}
