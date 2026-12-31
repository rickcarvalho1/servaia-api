'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function CancellationSettingsPage() {
  const supabase = createClient()
  const [businessId, setBusinessId] = useState('')
  const [enabled, setEnabled] = useState(false)
  const [type, setType] = useState('flat')
  const [amount, setAmount] = useState('40')
  const [hours, setHours] = useState('24')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase.from('team_members').select('business_id').eq('user_id', user.id).single()
      const businessId = member?.business_id || ''
      const { data: company } = await supabase.from('service_companies').select('id, cancellation_fee_enabled, cancellation_fee_type, cancellation_fee_amount, cancellation_notice_hours').eq('id', businessId).maybeSingle()
      setBusinessId(company?.id || businessId)
      setEnabled(Boolean(company?.cancellation_fee_enabled))
      setType(company?.cancellation_fee_type || 'flat')
      setAmount(String(company?.cancellation_fee_amount ?? 40))
      setHours(String(company?.cancellation_notice_hours ?? 24))
    }
    load()
  }, [])

  async function save() {
    await supabase.from('service_companies').update({
      cancellation_fee_enabled: enabled,
      cancellation_fee_type: type,
      cancellation_fee_amount: Number(amount) || 0,
      cancellation_notice_hours: Number(hours) || 24,
    }).eq('id', businessId)
    setSaved(true)
  }

  return (
    <div className="sv-page space-y-4">
      <Link href="/dashboard/settings" className="text-sm sv-muted">Settings</Link>
      <h1 className="sv-title">Cancellation fee</h1>
      <div className="sv-card space-y-3">
        <label className="flex items-center justify-between gap-3">
          <span>Cancellation fee on</span>
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        </label>
        <label className="block text-sm">Fee type
          <select className="sv-input mt-1" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="flat">Dollar amount</option>
            <option value="percent">Percent of the visit</option>
          </select>
        </label>
        <label className="block text-sm">Amount
          <input className="sv-input mt-1" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="block text-sm">Notice window in hours
          <input className="sv-input mt-1" value={hours} onChange={(e) => setHours(e.target.value)} />
        </label>
        <button className="sv-btn sv-btn-primary w-full" onClick={save}>Save</button>
        {saved && <p>Saved.</p>}
      </div>
    </div>
  )
}
