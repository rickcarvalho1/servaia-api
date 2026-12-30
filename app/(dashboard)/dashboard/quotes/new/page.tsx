'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

type Line = { description: string; quantity: string; price: string }

export default function NewQuotePage() {
  const router = useRouter()
  const supabase = createClient()
  const [customers, setCustomers] = useState<any[]>([])
  const [customerId, setCustomerId] = useState('')
  const [lines, setLines] = useState<Line[]>([{ description: '', quantity: '1', price: '' }])
  const [deposit, setDeposit] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [catalog, setCatalog] = useState<any[]>([])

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

  useEffect(() => {
    if (!customerId) return
    fetch(`/api/pricing?customerId=${customerId}`)
      .then(res => res.json())
      .then(data => {
        const prices = data.prices || []
        setCatalog(prices)
        if (prices[0]) setLines([{ description: prices[0].name, quantity: '1', price: String(prices[0].price) }])
      })
      .catch(() => setCatalog([]))
  }, [customerId])

  const total = useMemo(() => {
    return lines.reduce((sum, line) => sum + (parseFloat(line.quantity) || 0) * (parseFloat(line.price) || 0), 0)
  }, [lines])

  function updateLine(index: number, field: keyof Line, value: string) {
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, [field]: value } : line)))
  }

  async function save(send: boolean) {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/quotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId,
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
    <div className="p-4 lg:p-8 max-w-3xl mx-auto space-y-6">
      <Link href="/dashboard/quotes" className="text-sm text-[#6B7490]">← Quotes</Link>
      <div>
        <h1 className="text-3xl font-bold text-[var(--foreground)]" >New quote</h1>
        <p className="text-sm sv-muted mt-1">Choose a customer, then tap their services.</p>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}

      <div className="bg-white rounded-xl border border-[var(--line)] p-5 space-y-4">
        <label className="block text-sm font-semibold">Customer</label>
        <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="w-full px-3 py-2 border border-[var(--line)] rounded-lg">
          <option value="">Select customer</option>
          {customers.map((customer) => (
            <option key={customer.id} value={customer.id}>{customer.full_name || customer.name}</option>
          ))}
        </select>
        {customers.length === 0 && (
          <p className="text-sm text-[#6B7490]">Add a customer first. The Free plan still uses the 10-customer cap.</p>
        )}
      </div>

      <div className="bg-white rounded-xl border border-[var(--line)] p-5 space-y-3">
        <h2 className="font-semibold text-[var(--foreground)]">Line items</h2>
        {catalog.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {catalog.map((item) => (
              <button key={item.serviceId} type="button" className="px-3 py-2 border rounded-lg text-sm" onClick={() => setLines((prev) => [...prev.filter(line => line.description || line.price), { description: item.name, quantity: '1', price: String(item.price) }])}>
                {item.name} ${Number(item.price).toFixed(2)}
              </button>
            ))}
          </div>
        )}
        {lines.filter((line) => line.description || line.price).map((line, index) => (
          <div key={index} className="flex justify-between text-sm">
            <span>{line.description}</span>
            <span>${Number(line.price || 0).toFixed(2)}</span>
          </div>
        ))}
        <details>
          <summary className="text-sm font-semibold">Quantity, deposit, and notes</summary>
          {lines.map((line, index) => (
            <label key={index} className="block text-sm mt-2">Quantity for {line.description || 'line'}
              <input className="sv-input mt-1" value={line.quantity} onChange={(e) => updateLine(index, 'quantity', e.target.value)} />
            </label>
          ))}
        </details>
        <button type="button" onClick={() => setLines((prev) => [...prev, { description: '', quantity: '1', price: '' }])} className="text-sm font-semibold text-[#4F8EF7]">
          + Add line item
        </button>
      </div>

      <div className="bg-white rounded-xl border border-[var(--line)] p-5 space-y-4">
        <div>
          <label className="block text-sm font-semibold">Deposit</label>
          <input value={deposit} onChange={(e) => setDeposit(e.target.value)} placeholder="0.00"
            className="w-full px-3 py-2 border border-[var(--line)] rounded-lg" />
          <p className="text-xs text-[#6B7490] mt-2">If you set a deposit, the customer pays it when they approve. The remaining balance is charged when the job is marked done.</p>
        </div>
        <div>
          <label className="block text-sm font-semibold">Notes</label>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3}
            className="w-full px-3 py-2 border border-[var(--line)] rounded-lg" />
        </div>
        <div className="flex items-center justify-between border-t border-[var(--line)] pt-4">
          <div>
            <div className="text-xs text-[#6B7490]">Preview total</div>
            <div className="text-2xl font-bold font-mono">${total.toFixed(2)}</div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => save(false)} disabled={busy || !customerId || total <= 0}
              className="text-sm underline disabled:opacity-50">
              Save draft
            </button>
            <button onClick={() => save(true)} disabled={busy || !customerId || total <= 0}
              className="sv-btn sv-btn-primary">
              {busy ? 'Saving…' : 'Save and send'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
