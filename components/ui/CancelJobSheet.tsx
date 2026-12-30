'use client'

import { useState } from 'react'

export default function CancelJobSheet({ jobId, onDone }: { jobId: string; onDone: () => void }) {
  const [offer, setOffer] = useState<{ offerFee: boolean; feeAmount: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function start() {
    setBusy(true)
    const res = await fetch('/api/jobs/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId, action: 'offer' }),
    })
    const data = await res.json()
    setBusy(false)
    if (!res.ok) setError(data.error || 'Could not cancel that visit.')
    else setOffer(data)
  }

  async function finish(action: 'charge' | 'waive') {
    setBusy(true)
    const res = await fetch('/api/jobs/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId, action }),
    })
    const data = await res.json()
    setBusy(false)
    if (!res.ok) setError(data.error || 'Could not cancel that visit.')
    else onDone()
  }

  if (!offer) {
    return (
      <div className="space-y-2">
        {error && <p className="sv-error">{error}</p>}
        <button className="sv-btn sv-btn-secondary w-full" disabled={busy} onClick={start}>Customer cancelled</button>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
      <div className="sv-card w-full max-w-md space-y-3">
        <h2 className="text-xl font-bold">Customer cancelled</h2>
        {offer.offerFee ? (
          <>
            <p className="sv-muted text-sm">This visit is inside the cancellation window.</p>
            <button className="sv-btn sv-btn-primary w-full" disabled={busy} onClick={() => finish('charge')}>Charge cancellation fee (${offer.feeAmount})</button>
            <button className="sv-btn sv-btn-secondary w-full" disabled={busy} onClick={() => finish('waive')}>Waive</button>
          </>
        ) : (
          <>
            <p className="sv-muted text-sm">No cancellation fee is due.</p>
            <button className="sv-btn sv-btn-primary w-full" disabled={busy} onClick={() => finish('waive')}>Mark cancelled</button>
          </>
        )}
        {error && <p className="sv-error">{error}</p>}
      </div>
    </div>
  )
}
