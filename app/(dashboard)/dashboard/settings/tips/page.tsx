'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function TipsSettingsPage() {
  const supabase = createClient()
  const [businessId, setBusinessId] = useState('')
  const [enabled, setEnabled] = useState(true)
  const [percents, setPercents] = useState('15, 20, 25')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase.from('team_members').select('business_id').eq('user_id', user.id).single()
      const businessId = member?.business_id || ''
      const { data: company } = await supabase.from('service_companies').select('id, tips_enabled, tip_percents').eq('id', businessId).maybeSingle()
      setBusinessId(company?.id || businessId)
      setEnabled(company?.tips_enabled !== false)
      setPercents((company?.tip_percents || [15, 20, 25]).join(', '))
    }
    load()
  }, [])

  async function save() {
    const tip_percents = percents.split(',').map((value) => Number(value.trim())).filter((value) => value > 0)
    await supabase.from('service_companies').update({ tips_enabled: enabled, tip_percents }).eq('id', businessId)
    setSaved(true)
  }

  return (
    <div className="sv-page space-y-4">
      <Link href="/dashboard/settings" className="text-sm sv-muted">Settings</Link>
      <h1 className="sv-title">Tips</h1>
      <div className="sv-card space-y-3">
        <label className="flex items-center justify-between gap-3">
          <span>Tips on</span>
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        </label>
        <label className="block text-sm">Preset percentages
          <input className="sv-input mt-1" value={percents} onChange={(e) => setPercents(e.target.value)} />
        </label>
        <button className="sv-btn sv-btn-primary w-full" onClick={save}>Save</button>
        {saved && <p>Saved.</p>}
      </div>
    </div>
  )
}
