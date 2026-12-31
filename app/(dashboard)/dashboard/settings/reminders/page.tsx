'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function ReminderSettingsPage() {
  const supabase = createClient()
  const [businessId, setBusinessId] = useState('')
  const [reminders, setReminders] = useState(true)
  const [sms, setSms] = useState(false)
  const [onTheWay, setOnTheWay] = useState(true)
  const [saved, setSaved] = useState(false)
  const [smsEnabled, setSmsEnabled] = useState(false)

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase.from('team_members').select('business_id').eq('user_id', user.id).single()
      const businessId = member?.business_id || ''
      const { data: company } = await supabase.from('service_companies').select('id, day_before_reminders, sms_reminders_enabled, on_the_way_enabled').eq('id', businessId).maybeSingle()
      setBusinessId(company?.id || businessId)
      setReminders(company?.day_before_reminders !== false)
      setSms(Boolean(company?.sms_reminders_enabled))
      setOnTheWay(company?.on_the_way_enabled !== false)
      const flags = await fetch('/api/settings/reminders').then((res) => res.ok ? res.json() : null)
      setSmsEnabled(Boolean(flags?.smsEnabled))
    }
    load()
  }, [])

  async function save() {
    await supabase.from('service_companies').update({
      day_before_reminders: reminders,
      sms_reminders_enabled: smsEnabled ? sms : false,
      on_the_way_enabled: onTheWay,
    }).eq('id', businessId)
    setSaved(true)
  }

  return (
    <div className="sv-page space-y-4">
      <Link href="/dashboard/settings" className="text-sm sv-muted">Settings</Link>
      <h1 className="sv-title">Reminders</h1>
      <div className="sv-card space-y-3">
        <label className="flex items-center justify-between gap-3"><span>Day-before reminder</span><input type="checkbox" checked={reminders} onChange={(e) => setReminders(e.target.checked)} /></label>
        {smsEnabled && (
          <label className="flex items-center justify-between gap-3"><span>SMS reminders</span><input type="checkbox" checked={sms} onChange={(e) => setSms(e.target.checked)} /></label>
        )}
        <label className="flex items-center justify-between gap-3"><span>On the way</span><input type="checkbox" checked={onTheWay} onChange={(e) => setOnTheWay(e.target.checked)} /></label>
        <button className="sv-btn sv-btn-primary w-full" onClick={save}>Save</button>
        {saved && <p>Saved.</p>}
      </div>
    </div>
  )
}
