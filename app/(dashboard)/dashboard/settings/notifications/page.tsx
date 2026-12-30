'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function NotificationSettingsPage() {
  const supabase = createClient()
  const [businessId, setBusinessId] = useState('')
  const [paymentNotice, setPaymentNotice] = useState('daily')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase.from('team_members').select('service_companies(id, payment_notice)').eq('user_id', user.id).single()
      const company = member?.service_companies as any
      setBusinessId(company?.id || '')
      setPaymentNotice(company?.payment_notice || 'daily')
    }
    load()
  }, [])

  return (
    <div className="sv-page space-y-4">
      <Link href="/dashboard/settings" className="text-sm sv-muted">Settings</Link>
      <h1 className="sv-title">Notifications</h1>
      <div className="sv-card space-y-3">
        <label className="block text-sm">Payment emails
          <select className="sv-input mt-1" value={paymentNotice} onChange={(e) => setPaymentNotice(e.target.value)}>
            <option value="every">Email me after every payment</option>
            <option value="daily">One daily summary</option>
            <option value="off">Off</option>
          </select>
        </label>
        <button className="sv-btn sv-btn-primary w-full" onClick={async () => {
          await supabase.from('service_companies').update({ payment_notice: paymentNotice }).eq('id', businessId)
          setSaved(true)
        }}>Save notifications</button>
        {saved && <p>Saved.</p>}
      </div>
    </div>
  )
}
