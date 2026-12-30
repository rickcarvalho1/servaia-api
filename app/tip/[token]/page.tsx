'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'

export default function TipPage() {
  const params = useParams()
  const token = params.token as string
  const [info, setInfo] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)
  const [custom, setCustom] = useState('')
  const [done, setDone] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    fetch(`/api/tips/${token}`).then(async (res) => {
      const data = await res.json()
      if (!res.ok) setError(data.error === 'expired' ? 'This tip link has expired.' : 'This tip link is not valid.')
      else {
        setInfo(data)
        if (data.alreadyTipped) setDone(data.tipAmount)
      }
    }).catch(() => setError('This tip link is not valid.'))
  }, [token])

  async function send(body: object) {
    setBusy(true)
    setError(null)
    const res = await fetch(`/api/tips/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await res.json()
    setBusy(false)
    if (!res.ok) setError(data.error || 'The tip did not go through.')
    else setDone(data.amount)
  }

  if (error && !info) return <div className="sv-page"><p className="sv-error">{error}</p></div>
  if (!info) return <div className="sv-page sv-muted">Loading…</div>
  if (done) {
    return (
      <div className="sv-page space-y-4">
        <h1 className="sv-title">Thank you</h1>
        <div className="sv-card space-y-2">
          <p className="text-2xl font-bold">Tip ${done}</p>
          <p className="sv-muted text-sm">{info.businessName} received your tip.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="sv-page space-y-4">
      <h1 className="sv-title">Add a tip?</h1>
      <p className="sv-muted text-sm">{info.businessName} · visit ${info.amount}</p>
      <div className="grid grid-cols-3 gap-2">
        {(info.percents || [15, 20, 25]).map((percent: number) => (
          <button key={percent} className="sv-btn sv-btn-secondary" disabled={busy} onClick={() => send({ percent })}>{percent}%</button>
        ))}
      </div>
      <label className="block text-sm">Custom
        <input className="sv-input mt-1" inputMode="decimal" value={custom} onChange={(e) => setCustom(e.target.value)} />
      </label>
      <button className="sv-btn sv-btn-primary w-full" disabled={busy || !custom} onClick={() => send({ customDollars: custom })}>Add tip</button>
      {error && <p className="sv-error">{error}</p>}
    </div>
  )
}
