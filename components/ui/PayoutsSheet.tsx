'use client'

import { useState } from 'react'

export default function PayoutsSheet({
  code,
  returnTo,
  onClose,
}: {
  code: 'PAYOUTS_NOT_CONNECTED' | 'PAYOUTS_PENDING'
  returnTo: string
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pending = code === 'PAYOUTS_PENDING'

  async function connect() {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/stripe/connect/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ returnTo }),
      })
      const data = await res.json()
      if (!res.ok || !data.url) throw new Error(data.error || 'Could not open payouts setup')
      window.location.href = data.url
    } catch (err: any) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
      <div className="sv-card w-full max-w-md space-y-4">
        <h2 className="text-xl font-bold">{pending ? 'Stripe is still verifying your account' : 'Connect your bank to get paid'}</h2>
        <p className="sv-muted text-sm">
          {pending
            ? "Stripe is still verifying your account. You can charge as soon as it's done."
            : 'Stripe handles this securely. Takes a few minutes. This job stays saved.'}
        </p>
        {error && <p className="sv-error">{error}</p>}
        <button className="sv-btn sv-btn-primary w-full" disabled={busy} onClick={connect}>
          {busy ? 'Opening…' : 'Connect payouts'}
        </button>
        <button className="block w-full text-center text-sm underline sv-muted" onClick={onClose}>Not now</button>
      </div>
    </div>
  )
}
