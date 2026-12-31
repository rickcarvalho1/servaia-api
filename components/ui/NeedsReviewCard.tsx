'use client'

import { useState } from 'react'

export default function NeedsReviewCard({
  jobId,
  onDone,
}: {
  jobId: string
  onDone?: () => void
}) {
  const [open, setOpen] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function decide(paid: boolean) {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/jobs/mark-paid', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobIds: [jobId], paid, method: 'cash' }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not update this job.')
      onDone?.()
      if (!onDone && typeof window !== 'undefined') window.location.reload()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="sv-card space-y-3">
      <button type="button" className="w-full text-left" onClick={() => setOpen((value) => !value)}>
        <p className="font-semibold">Needs review</p>
        {!open && <p className="sv-muted text-sm">Tap to see why, then mark paid or not paid.</p>}
      </button>
      {open && (
        <div className="space-y-3">
          <p>This cash job was saved without a clear paid record, so it is not counted as collected yet. Confirm whether the customer paid.</p>
          {error && <p className="sv-error">{error}</p>}
          <button type="button" className="sv-btn sv-btn-primary w-full" disabled={busy} onClick={() => decide(true)}>
            {busy ? 'Saving…' : 'Mark paid'}
          </button>
          <button type="button" className="sv-btn sv-btn-secondary w-full" disabled={busy} onClick={() => decide(false)}>
            Mark not paid
          </button>
        </div>
      )}
    </div>
  )
}
