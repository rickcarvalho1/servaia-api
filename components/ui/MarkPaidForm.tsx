'use client'

import { useEffect, useState } from 'react'

const METHODS = [
  { id: 'cash', label: 'Cash' },
  { id: 'check', label: 'Check' },
  { id: 'zelle', label: 'Zelle' },
  { id: 'venmo', label: 'Venmo' },
  { id: 'other', label: 'Other' },
]

export default function MarkPaidForm({
  jobId,
  remaining,
  onDone,
  compact = false,
}: {
  jobId: string
  remaining: number
  onDone?: () => void
  compact?: boolean
}) {
  const [more, setMore] = useState(!compact)
  const [method, setMethod] = useState('cash')
  const [amount, setAmount] = useState(remaining.toFixed(2))
  const [receivedOn, setReceivedOn] = useState('')
  useEffect(() => {
    fetch('/api/timezone').then((res) => res.ok ? res.json() : null).then((data) => {
      if (data?.today) setReceivedOn(data.today)
      else {
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
        setReceivedOn(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()))
      }
    }).catch(() => {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
      setReceivedOn(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()))
    })
  }, [])
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [requestId] = useState(() => crypto.randomUUID())

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/jobs/mark-paid', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId, method, amount: Number(amount), receivedOn, note, requestId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not mark paid. Try again.')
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
      <p className="font-semibold">Mark as paid</p>
      <p className="sv-muted text-sm">Remaining ${remaining.toFixed(2)}</p>
      <div className="flex flex-wrap gap-2">
        {METHODS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setMethod(item.id)}
            className={`sv-btn ${method === item.id ? 'sv-btn-primary' : 'sv-btn-secondary'}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <label className="block text-sm">
        Amount
        <input className="sv-input mt-1" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </label>
      {compact && !more && (
        <button type="button" className="text-sm underline" onClick={() => setMore(true)}>Date or note</button>
      )}
      {more && (
        <>
          <label className="block text-sm">
            Date received
            <input className="sv-input mt-1" type="date" value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} />
          </label>
          <label className="block text-sm">
            Check number or note
            <input className="sv-input mt-1" value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </>
      )}
      {error && <p className="sv-error">{error}</p>}
      <button type="button" className="sv-btn sv-btn-primary w-full" disabled={busy} onClick={submit}>
        {busy ? 'Saving…' : 'Mark as paid'}
      </button>
    </div>
  )
}
