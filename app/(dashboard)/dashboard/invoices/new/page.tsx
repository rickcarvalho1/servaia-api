'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

type Line = { description: string; quantity: string; price: string }

export default function NewInvoicePage() {
  const supabase = createClient()
  const [customers, setCustomers] = useState<any[]>([])
  const [customerId, setCustomerId] = useState('')
  const [lines, setLines] = useState<Line[]>([{ description: '', quantity: '1', price: '' }])
  const [error, setError] = useState('')
  const [upgrade, setUpgrade] = useState(false)
  const [busy, setBusy] = useState(false)
  const [success, setSuccess] = useState<any>(null)
  const [catalog, setCatalog] = useState<any[]>([])

  useEffect(() => {
    async function load() {
      const status = await fetch('/api/billing/status')
      const plan = await status.json()
      if (!plan.proActive) {
        setUpgrade(true)
        return
      }
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase.from('team_members').select('business_id').eq('user_id', user.id).single()
      if (!member) return
      const { data } = await supabase.from('customers').select('id, full_name, stripe_payment_method').eq('business_id', member.business_id).order('full_name')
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
    setLines(prev => prev.map((line, i) => i === index ? { ...line, [field]: value } : line))
  }

  async function charge() {
    setBusy(true)
    setError('')
    try {
      const createRes = await fetch('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId,
          lineItems: lines.map(line => ({
            description: line.description,
            quantity: parseFloat(line.quantity) || 1,
            price: parseFloat(line.price) || 0,
          })),
        }),
      })
      const created = await createRes.json()
      if (!createRes.ok) throw new Error(created.error || 'Could not create invoice')

      const chargeRes = await fetch(`/api/invoices/${created.invoice.id}/charge`, { method: 'POST' })
      const charged = await chargeRes.json()
      if (!chargeRes.ok) throw new Error(charged.error || 'Charge failed')
      setSuccess(charged)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (upgrade) {
    return (
      <div className="p-8 max-w-2xl">
        <h1 className="text-3xl font-bold mb-3">Batch invoice</h1>
        <p className="text-[#6B7490] mb-4">Batch invoicing is included with Servaia Pro.</p>
        <Link href="/dashboard/billing" className="inline-block px-4 py-2 bg-[#0E1117] text-white rounded-lg">Upgrade to Pro</Link>
      </div>
    )
  }

  if (success) {
    return (
      <div className="p-8 max-w-lg">
        <h1 className="text-2xl font-bold mb-2">Invoice charged</h1>
        <p className="text-[#6B7490] mb-4">${success.amount} · {success.status}</p>
        <Link href="/dashboard/jobs" className="underline">View jobs</Link>
      </div>
    )
  }

  return (
    <div className="p-8 max-w-3xl mx-auto space-y-6">
      <h1 className="text-3xl font-bold">Batch invoice</h1>
      <p className="text-sm text-[#6B7490]">Add line items, then charge the payment method on file in one tap.</p>
      {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}
      <select value={customerId} onChange={e => setCustomerId(e.target.value)} className="w-full px-3 py-2 border rounded-lg">
        <option value="">Select customer</option>
        {customers.map(c => <option key={c.id} value={c.id}>{c.full_name}</option>)}
      </select>
      {catalog.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {catalog.map((item) => (
            <button key={item.serviceId} type="button" className="px-3 py-2 border rounded-lg text-sm" onClick={() => setLines((prev) => [...prev.filter(line => line.description || line.price), { description: item.name, quantity: '1', price: String(item.price) }])}>
              {item.name} ${Number(item.price).toFixed(2)}
            </button>
          ))}
        </div>
      )}
      <div className="space-y-3">
        {lines.map((line, index) => (
          <div key={index} className="grid grid-cols-12 gap-2">
            <input value={line.description} onChange={e => updateLine(index, 'description', e.target.value)} placeholder="Description"
              className="col-span-6 px-3 py-2 border rounded-lg" />
            <input value={line.quantity} onChange={e => updateLine(index, 'quantity', e.target.value)} placeholder="Qty"
              className="col-span-2 px-3 py-2 border rounded-lg" />
            <input value={line.price} onChange={e => updateLine(index, 'price', e.target.value)} placeholder="Price"
              className="col-span-3 px-3 py-2 border rounded-lg" />
            <button type="button" onClick={() => setLines(prev => prev.filter((_, i) => i !== index))} className="col-span-1 text-sm">✕</button>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => setLines(prev => [...prev, { description: '', quantity: '1', price: '' }])}
        className="text-sm font-semibold">+ Add line item</button>
      <div className="flex items-center justify-between border-t pt-4">
        <p className="text-xl font-bold">Total ${total.toFixed(2)}</p>
        <button onClick={charge} disabled={busy || !customerId || total <= 0}
          className="px-5 py-3 bg-[#0E1117] text-white rounded-lg disabled:opacity-50">
          {busy ? 'Charging…' : 'Charge card on file'}
        </button>
      </div>
    </div>
  )
}
