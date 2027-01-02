'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { resolveCustomTip, tipAmountCents, type CustomTipMode } from '@/lib/tips'
import CustomTipField from '@/components/ui/CustomTipField'

export default function TipPage() {
  const params = useParams()
  const token = params.token as string
  const [info, setInfo] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)
  const [custom, setCustom] = useState('')
  const [customMode, setCustomMode] = useState<CustomTipMode>('dollar')
  const [done, setDone] = useState<string | null>(null)
  const [skipped, setSkipped] = useState(false)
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

  const header = (
    <div className="flex items-center gap-3">
      {info.logoUrl ? (
        <img src={info.logoUrl} alt="" className="h-10 w-10 rounded-full object-cover" />
      ) : (
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent)] text-sm font-semibold text-white">
          {String(info.businessName || 'S').slice(0, 1)}
        </div>
      )}
      <p className="font-semibold">{info.businessName}</p>
    </div>
  )

  if (done) {
    return (
      <div className="sv-page space-y-4">
        {header}
        <h1 className="sv-title">Thank you</h1>
        <div className="sv-card space-y-2">
          <p className="text-2xl font-bold">Tip ${done}</p>
          <p className="sv-muted text-sm">{info.businessName} received your tip.</p>
        </div>
      </div>
    )
  }

  if (skipped) {
    return (
      <div className="sv-page space-y-4">
        {header}
        <h1 className="sv-title">No tip added</h1>
        <p className="sv-muted text-sm">You can close this page.</p>
      </div>
    )
  }

  const jobCents = Math.round(Number(info.amount || 0) * 100)

  return (
    <div className="sv-page space-y-4">
      {header}
      <h1 className="sv-title">Add a tip?</h1>
      <p className="sv-muted text-sm">Visit ${info.amount}</p>
      <div className="grid grid-cols-3 gap-2">
        {(info.percents || [15, 20, 25]).map((percent: number) => {
          const dollars = (tipAmountCents(jobCents, { percent }) / 100).toFixed(2)
          return (
            <button key={percent} className="sv-btn sv-btn-secondary flex-col gap-1 py-3" disabled={busy} onClick={() => send({ percent })}>
              <span>{percent}%</span>
              <span className="text-sm font-normal">${dollars}</span>
            </button>
          )
        })}
      </div>
      <CustomTipField
        jobAmountCents={jobCents}
        mode={customMode}
        value={custom}
        onMode={setCustomMode}
        onValue={setCustom}
      />
      <button
        className="sv-btn sv-btn-primary w-full"
        disabled={busy || !resolveCustomTip(jobCents, { mode: customMode, value: custom }).ok}
        onClick={() => send(customMode === 'percent' ? { customPercent: custom } : { customDollars: custom })}
      >
        Add tip
      </button>
      <button type="button" className="w-full text-sm underline" disabled={busy} onClick={() => setSkipped(true)}>No tip</button>
      {error && <p className="sv-error">{error}</p>}
    </div>
  )
}
