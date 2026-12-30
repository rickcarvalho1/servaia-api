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
      <div className="p-8 max-w-2xl">
        <h1 className="text-3xl font-bold mb-3">Recurring billing</h1>
        <p className="text-[#6B7490] mb-4">{error}</p>
        <Link href="/dashboard/billing" className="inline-block px-4 py-2 bg-[var(--foreground)] text-white rounded-lg">Upgrade to Pro</Link>
      </div>
    )
  }

  return (
    <div className="p-8 max-w-4xl mx-auto space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-[var(--foreground)]">Recurring billing</h1>
        <p className="text-sm text-[#6B7490] mt-1">Charge a saved card or bank account on a schedule. Servaia runs the charge; Stripe Billing is not used for customer jobs.</p>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}

      <form onSubmit={createPlan} className="bg-white border border-[var(--line)] rounded-xl p-6 space-y-4">
        <h2 className="font-semibold">New recurring plan</h2>
        <select required value={form.customerId} onChange={e => {
          const customerId = e.target.value
          setForm({ ...form, customerId })
          if (!customerId) return
          fetch(`/api/pricing?customerId=${customerId}`).then(res => res.json()).then(data => {
            const first = (data.prices || [])[0]
            if (first) setForm(prev => ({ ...prev, customerId, amount: String(first.price), description: first.name }))
          }).catch(() => {})
        }}
          className="w-full px-3 py-2 border border-[var(--line)] rounded-lg">
          <option value="">Select customer</option>
          {customers.map(c => (
            <option key={c.id} value={c.id}>{c.full_name}{c.stripe_payment_method ? '' : ' (no payment method)'}</option>
          ))}
        </select>
        <input required value={form.description} onChange={e => setForm({ ...form, description: e.target.value })}
          className="w-full px-3 py-2 border border-[var(--line)] rounded-lg" placeholder="Description" />
        <input required type="number" min="0.50" step="0.01" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })}
          className="w-full px-3 py-2 border border-[var(--line)] rounded-lg" placeholder="Amount" />
        <select value={form.frequency} onChange={e => setForm({ ...form, frequency: e.target.value })}
          className="w-full px-3 py-2 border border-[var(--line)] rounded-lg">
          <option value="weekly">Weekly</option>
          <option value="biweekly">Biweekly</option>
          <option value="monthly">Monthly</option>
          <option value="custom">Custom</option>
        </select>
        {form.frequency === 'custom' && (
          <input type="number" min="1" max="365" value={form.customIntervalDays} onChange={e => setForm({ ...form, customIntervalDays: e.target.value })}
            className="w-full px-3 py-2 border border-[var(--line)] rounded-lg" placeholder="Interval in days" />
        )}
        <div className="grid grid-cols-2 gap-3">
          <input required type="date" value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })}
            className="w-full px-3 py-2 border border-[var(--line)] rounded-lg" />
          <input type="date" value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })}
            className="w-full px-3 py-2 border border-[var(--line)] rounded-lg" />
        </div>
        <button disabled={saving} className="px-4 py-2 bg-[var(--foreground)] text-white rounded-lg disabled:opacity-50">
          {saving ? 'Saving…' : 'Create plan'}
        </button>
      </form>

      <div className="bg-white border border-[var(--line)] rounded-xl divide-y">
        {plans.length === 0 && <p className="p-6 text-sm text-[#6B7490]">No recurring plans yet.</p>}
        {plans.map(plan => (
          <div key={plan.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
            <div>
              <p className="font-semibold">{plan.customers?.full_name || plan.customers?.name || 'Customer'}</p>
              <p className="text-sm text-[#6B7490]">
                ${(plan.amount_cents / 100).toFixed(2)} · {plan.frequency} · next {plan.next_charge_date} · {plan.status}
              </p>
            </div>
            <div className="flex gap-2">
              {plan.status === 'active' && <button onClick={() => act(plan.id, 'pause')} className="px-3 py-1.5 border rounded-lg text-sm">Pause</button>}
              {plan.status === 'paused' && <button onClick={() => act(plan.id, 'resume')} className="px-3 py-1.5 border rounded-lg text-sm">Resume</button>}
              {plan.status !== 'cancelled' && plan.status !== 'completed' && (
                <button onClick={() => act(plan.id, 'cancel')} className="px-3 py-1.5 border rounded-lg text-sm text-red-600">Cancel</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
