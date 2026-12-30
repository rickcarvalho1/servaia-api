'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'

const ZONES = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Phoenix', 'Pacific/Honolulu']

export default function TimezoneSettingsPage() {
  const [timeZone, setTimeZone] = useState('America/New_York')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    fetch('/api/timezone').then((res) => res.json()).then((data) => {
      if (data.timeZone) setTimeZone(data.timeZone)
    })
  }, [])

  return (
    <div className="sv-page space-y-4">
      <Link href="/dashboard/settings" className="text-sm sv-muted">Settings</Link>
      <h1 className="sv-title">Time zone</h1>
      <div className="sv-card space-y-3">
        <p className="sv-muted text-sm">Receipts, today, and reports use this time zone.</p>
        <label className="block text-sm">Business time zone
          <select className="sv-input mt-1" value={timeZone} onChange={(e) => setTimeZone(e.target.value)}>
            {ZONES.map((zone) => <option key={zone} value={zone}>{zone.replaceAll('_', ' ')}</option>)}
          </select>
        </label>
        <button className="sv-btn sv-btn-primary w-full" onClick={async () => {
          await fetch('/api/timezone', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ timeZone, force: true }) })
          setSaved(true)
        }}>Save time zone</button>
        {saved && <p>Saved.</p>}
      </div>
    </div>
  )
}
