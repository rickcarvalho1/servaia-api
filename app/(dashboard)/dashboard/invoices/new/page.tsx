'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import CustomerPick, { ServicePick } from '@/components/ui/CustomerPick'
import PayoutsSheet from '@/components/ui/PayoutsSheet'

export default function NewInvoicePage() {
  const supabase = createClient()
  const [customers, setCustomers] = useState<any[]>([])
  const [customer, setCustomer] = useState<any>(null)
  const [catalog, setCatalog] = useState<any[]>([])
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [prices, setPrices] = useState<Record<string, number>>({})
  const [error, setError] = useState('')
  const [upgrade, setUpgrade] = useState(false)
  const [busy, setBusy] = useState(false)
  const [success, setSuccess] = useState<any>(null)
  const [payoutSheet, setPayoutSheet] = useState<'PAYOUTS_NOT_CONNECTED' | 'PAYOUTS_PENDING' | null>(null)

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
      const { data } = await supabase.from('customers').select('id, full_name, name, stripe_payment_method').eq('business_id', member.business_id).order('full_name')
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
    for (const row of rows) map[row.serviceId] = Number(row.price)
    setPrices(map)
  }

  const lines = catalog.filter((item) => picked[item.serviceId]).map((item) => ({
    description: item.name,
    quantity: 1,
    price: Number(prices[item.serviceId] ?? item.price ?? 0),
  }))

  const total = useMemo(() => lines.reduce((sum, line) => sum + line.price, 0), [lines])

  async function charge() {
    if (!customer) return
    setBusy(true)
    setError('')
    try {
      const createRes = await fetch('/api/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customerId: customer.id, lineItems: lines }),
      })
      const created = await createRes.json()
      if (!createRes.ok) throw new Error(created.error || 'Could not create invoice')
      const chargeRes = await fetch(`/api/invoices/${created.invoice.id}/charge`, { method: 'POST' })
      const charged = await chargeRes.json()
      if (charged.code === 'PAYOUTS_NOT_CONNECTED' || charged.code === 'PAYOUTS_PENDING') {
        setPayoutSheet(charged.code)
        return
      }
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
      <div className="sv-page space-y-4">
        <h1 className="sv-title">Invoice</h1>
        <p>Batch invoicing is included with Servaia Pro.</p>
        <Link href="/dashboard/billing" className="sv-btn sv-btn-primary">Upgrade to Pro</Link>
      </div>
    )
  }

  if (success) {
    return (
      <div className="sv-page space-y-4">
        <h1 className="sv-title">Invoice charged</h1>
        <p>${success.amount} · {success.status}</p>
        <Link href="/dashboard/jobs" className="sv-btn sv-btn-primary">View jobs</Link>
      </div>
    )
  }

  return (
    <div className="sv-page space-y-4">
      <Link href="/dashboard/money" className="text-sm sv-muted">Money</Link>
      <h1 className="sv-title">Invoice</h1>
      {payoutSheet && <PayoutsSheet code={payoutSheet} returnTo="/dashboard/invoices/new" onClose={() => setPayoutSheet(null)} />}
      {error && <p className="sv-error">{error}</p>}
      <CustomerPick customers={customers} selectedId={customer?.id} onPick={chooseCustomer} />
      {customer && (
        <ServicePick
          services={catalog.map((item) => ({ id: item.serviceId, name: item.name, default_price: item.price }))}
          prices={prices}
          picked={picked}
          onToggle={(service) => setPicked((prev) => ({ ...prev, [service.id]: !prev[service.id] }))}
        />
      )}
      {customer && (
        <div className="sv-action space-y-2">
          <div className="flex justify-between font-semibold">
            <span>Total</span>
            <span>${total.toFixed(2)}</span>
          </div>
          <button onClick={charge} disabled={busy || total <= 0} className="sv-btn sv-btn-primary w-full">
            {busy ? 'Charging…' : 'Charge card'}
          </button>
        </div>
      )}
    </div>
  )
}
