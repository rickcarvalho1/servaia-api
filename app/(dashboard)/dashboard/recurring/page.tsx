'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function RecurringPage() {
  const supabase = createClient()
  const [plans, setPlans] = useState<any[]>([])
  const [customers, setCustomers] = useState<any[]>([])
  const [error, setError] = useState('')
  const [upgrade, setUpgrade] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    customerId: '',
    amount: '',
    frequency: 'monthly',
    customIntervalDays: '30',
    startDate: '',
    endDate: '',
    description: 'Recurring service',
  })

  async function load() {
    const res = await fetch('/api/recurring')
    const data = await res.json()
    if (res.status === 402) {
      setUpgrade(true)
      setError(data.error)
      return
    }
    if (!res.ok) {
      setError(data.error || 'Could not load recurring plans')
      return
    }
    setPlans(data.plans || [])
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { data: member } = await supabase.from('team_members').select('business_id').eq('user_id', user.id).single()
    if (!member) return
    const { data: custs } = await supabase.from('customers').select('id, full_name, stripe_payment_method').eq('business_id', member.business_id).order('full_name')
    setCustomers(custs || [])
  }

  useEffect(() => { load() }, [])
  useEffect(() => {
    fetch('/api/timezone').then((res) => res.ok ? res.json() : null).then((data) => {
      if (data?.today) setForm((prev) => ({ ...prev, startDate: prev.startDate || data.today }))
    }).catch(() => {})
  }, [])

  async function createPlan(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    const res = await fetch('/api/recurring', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })
    const data = await res.json()
    setSaving(false)
    if (!res.ok) {
      setError(data.error || 'Could not create plan')
      return
    }
    await load()
  }

  async function act(id: string, action: 'pause' | 'resume' | 'cancel') {
    const res = await fetch(`/api/recurring/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    })
    const data = await res.json()
    if (!res.ok) setError(data.error || 'Could not update plan')
    else await load()
  }

  if (upgrade) {
    return (
      <div className="sv-page space-y-4">
        <h1 className="sv-title">Repeat billing</h1>
        <p>{error}</p>
        <Link href="/dashboard/billing" className="sv-btn sv-btn-primary">Upgrade to Pro</Link>
      </div>
    )
  }

  return (
    <div className="sv-page space-y-4">
      <Link href="/dashboard/money" className="text-sm sv-muted">Money</Link>
      <h1 className="sv-title">Repeat billing</h1>
      <p className="sv-muted text-sm">Charge a saved card or bank account on a schedule.</p>
      {error && <p className="sv-error">{error}</p>}

      <form onSubmit={createPlan} className="sv-card space-y-3">
        <h2 className="font-semibold">New plan</h2>
        <label className="block text-sm">Customer
          <select required className="sv-input mt-1" value={form.customerId} onChange={e => {
            const customerId = e.target.value
            setForm({ ...form, customerId })
            if (!customerId) return
            fetch(`/api/pricing?customerId=${customerId}`).then(res => res.json()).then(data => {
              const first = (data.prices || [])[0]
              if (first) setForm(prev => ({ ...prev, customerId, amount: String(first.price), description: first.name }))
            }).catch(() => {})
          }}>
            <option value="">Select customer</option>
            {customers.map(c => (
              <option key={c.id} value={c.id}>{c.full_name}{c.stripe_payment_method ? '' : ' (no payment method)'}</option>
            ))}
          </select>
        </label>
        <label className="block text-sm">Description
          <input required className="sv-input mt-1" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
        </label>
        <label className="block text-sm">Amount
          <input required className="sv-input mt-1" type="number" min="0.50" step="0.01" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} />
        </label>
        <label className="block text-sm">How often
          <select className="sv-input mt-1" value={form.frequency} onChange={e => setForm({ ...form, frequency: e.target.value })}>
            <option value="weekly">Weekly</option>
            <option value="biweekly">Biweekly</option>
            <option value="monthly">Monthly</option>
            <option value="custom">Custom</option>
          </select>
        </label>
        {form.frequency === 'custom' && (
          <label className="block text-sm">Days between charges
            <input className="sv-input mt-1" type="number" min="1" max="365" value={form.customIntervalDays} onChange={e => setForm({ ...form, customIntervalDays: e.target.value })} />
          </label>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">Start
            <input required className="sv-input mt-1" type="date" value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} />
          </label>
          <label className="block text-sm">End
            <input className="sv-input mt-1" type="date" value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} />
          </label>
        </div>
        <button disabled={saving} className="sv-btn sv-btn-primary w-full">
          {saving ? 'Saving…' : 'Create plan'}
        </button>
      </form>

      <div className="sv-card space-y-3">
        {plans.length === 0 && <p className="sv-muted text-sm">No recurring plans yet.</p>}
        {plans.map(plan => (
          <div key={plan.id} className="border-t border-[var(--line)] pt-3 first:border-0 first:pt-0 space-y-2">
            <p className="font-semibold">{plan.customers?.full_name || plan.customers?.name || 'Customer'}</p>
            <p className="sv-muted text-sm">
              ${(plan.amount_cents / 100).toFixed(2)} · {plan.frequency} · next {plan.next_charge_date} · {plan.status}
            </p>
            <div className="flex gap-2">
              {plan.status === 'active' && <button onClick={() => act(plan.id, 'pause')} className="sv-btn sv-btn-secondary">Pause</button>}
              {plan.status === 'paused' && <button onClick={() => act(plan.id, 'resume')} className="sv-btn sv-btn-secondary">Resume</button>}
              {plan.status !== 'cancelled' && plan.status !== 'completed' && (
                <button onClick={() => act(plan.id, 'cancel')} className="sv-btn sv-btn-secondary">Cancel</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
