'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function RefundButton({
  jobId,
  stripeChargeId,
  amount,
}: {
  jobId: string
  stripeChargeId: string
  amount: number
}) {
  const router = useRouter()
  const [showConfirm, setShowConfirm] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleRefund() {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/jobs/refund', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId, stripeChargeId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Refund failed')
      router.refresh()
    } catch (err: any) {
      setError(err.message)
      setLoading(false)
    }
  }

  if (!showConfirm) {
    return <button onClick={() => setShowConfirm(true)} className="sv-btn sv-btn-secondary w-full">Refund</button>
  }

  return (
    <div className="sv-card space-y-3">
      <p className="font-semibold">Refund ${amount.toFixed(2)}?</p>
      <p className="sv-muted text-sm">This sends the money back to the customer.</p>
      <p className="sv-muted text-sm">The original processing fee isn't returned.</p>
      {error && <p className="sv-error">{error}</p>}
      <button onClick={handleRefund} disabled={loading} className="sv-btn sv-btn-primary w-full">{loading ? 'Refunding…' : 'Confirm refund'}</button>
      <button onClick={() => setShowConfirm(false)} className="sv-btn sv-btn-secondary w-full">Cancel</button>
    </div>
  )
}
