'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function BusinessSettingsPage() {
  const supabase = createClient()
  const [businessId, setBusinessId] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase.from('team_members').select('service_companies(id, name, company_name)').eq('user_id', user.id).single()
      const company = member?.service_companies as any
      setBusinessId(company?.id || '')
      setCompanyName(company?.company_name || company?.name || '')
    }
    load()
  }, [])

  return (
    <div className="sv-page space-y-4">
      <Link href="/dashboard/settings" className="text-sm sv-muted">Settings</Link>
      <h1 className="sv-title">Business</h1>
      <div className="sv-card space-y-3">
        <label className="block text-sm">Business name
          <input className="sv-input mt-1" value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
        </label>
        <button className="sv-btn sv-btn-primary w-full" onClick={async () => {
          await supabase.from('service_companies').update({ company_name: companyName }).eq('id', businessId)
          setSaved(true)
        }}>Save business</button>
        {saved && <p>Saved.</p>}
      </div>
    </div>
  )
}
