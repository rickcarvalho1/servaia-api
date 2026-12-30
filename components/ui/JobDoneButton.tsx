'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import PayoutsSheet from '@/components/ui/PayoutsSheet'

export default function JobDoneButton({ jobId }: { jobId: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sheet, setSheet] = useState<'PAYOUTS_NOT_CONNECTED' | 'PAYOUTS_PENDING' | null>(null)

  async function finish() {
    setBusy(true)
    setError(null)
    const res = await fetch('/api/jobs/complete-scheduled', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId }),
    })
    const data = await res.json()
    setBusy(false)
    if (data.code === 'PAYOUTS_NOT_CONNECTED' || data.code === 'PAYOUTS_PENDING') {
      setSheet(data.code)
      return
    }
    if (!res.ok) {
      setError(data.error || 'Could not finish that job.')
      return
    }
    router.refresh()
  }

  return (
    <div className="space-y-2">
      {error && <p className="sv-error">{error}</p>}
      <button className="sv-btn sv-btn-primary w-full" disabled={busy} onClick={finish}>{busy ? 'Working…' : 'Job Done'}</button>
      {sheet && <PayoutsSheet code={sheet} returnTo={`/dashboard/jobs/${jobId}`} onClose={() => setSheet(null)} />}
    </div>
  )
}
