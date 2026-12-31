'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

export default function VisitActions({
  jobId,
  seriesId,
  seriesStatus,
  assignedTo,
}: {
  jobId: string
  seriesId?: string | null
  seriesStatus?: string | null
  assignedTo?: string | null
}) {
  const router = useRouter()
  const [mode, setMode] = useState<'move' | 'skip' | 'assign' | null>(null)
  const [scope, setScope] = useState<'one' | 'future'>('one')
  const [day, setDay] = useState('')
  const [time, setTime] = useState('08:00')
  const [crew, setCrew] = useState(assignedTo || '')
  const [sheet, setSheet] = useState(false)
  const [notified, setNotified] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const seriesOpen = Boolean(seriesId) && seriesStatus !== 'stopped'

  useEffect(() => {
    fetch(`/api/jobs/on-the-way?jobId=${jobId}`)
      .then((res) => res.ok ? res.json() : null)
      .then((data) => { if (data?.notified) setNotified(true) })
      .catch(() => {})
  }, [jobId])

  function open(next: 'move' | 'skip' | 'assign') {
    setError(null)
    setScope('one')
    setMode(next)
  }

  async function post(body: object) {
    setError(null)
    const res = await fetch('/api/jobs/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId, scope, ...body }),
    })
    const data = await res.json()
    if (!res.ok) setError(data.error || 'Could not update that visit.')
    else {
      setMode(null)
      router.refresh()
    }
  }

  async function send(minutes: number | null) {
    setBusy(true)
    setError(null)
    const res = await fetch('/api/jobs/on-the-way', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId, minutes }),
    })
    const data = await res.json()
    setBusy(false)
    if (!res.ok) {
      setError(data.error || 'Could not send that message.')
      return
    }
    setSheet(false)
    setNotified(true)
  }

  return (
    <div className="space-y-3">
      {notified ? (
        <p className="sv-muted text-sm text-center">Customer notified</p>
      ) : (
        <button className="sv-btn sv-btn-secondary w-full" onClick={() => setSheet(true)}>On the way</button>
      )}
      <div className="grid grid-cols-3 gap-2">
        <button className="sv-btn sv-btn-secondary" onClick={() => open('move')}>Move</button>
        <button className="sv-btn sv-btn-secondary" onClick={() => open('skip')}>Skip</button>
        <button className="sv-btn sv-btn-secondary whitespace-nowrap" onClick={() => open('assign')}>Assign</button>
      </div>
      {seriesOpen && (
        <div className="pt-1">
          <p className="sv-muted text-sm">Repeat settings</p>
          <div className="mt-2 flex gap-4">
            {seriesStatus === 'paused' ? (
              <button className="text-sm underline" onClick={() => post({ action: 'series', status: 'active' })}>Resume</button>
            ) : (
              <button className="text-sm underline" onClick={() => post({ action: 'series', status: 'paused' })}>Pause</button>
            )}
            <button className="text-sm underline" onClick={() => post({ action: 'series', status: 'stopped' })}>Stop repeating</button>
          </div>
        </div>
      )}
      {mode && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="sv-card w-full max-w-md space-y-3">
            <h2 className="text-xl font-bold">{mode === 'move' ? 'Move visit' : mode === 'skip' ? 'Skip visit' : 'Assign'}</h2>
            {seriesId && (
              <div className="flex gap-2">
                <button className={`sv-btn sv-btn-secondary ${scope === 'one' ? 'font-semibold' : ''}`} onClick={() => setScope('one')}>Just this visit</button>
                <button className={`sv-btn sv-btn-secondary ${scope === 'future' ? 'font-semibold' : ''}`} onClick={() => setScope('future')}>This and future visits</button>
              </div>
            )}
            {mode === 'move' && (
              <>
                <input className="sv-input" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
                <input className="sv-input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
                <button className="sv-btn sv-btn-primary w-full" onClick={() => post({ action: 'move', day, time })}>Save move</button>
              </>
            )}
            {mode === 'skip' && (
              <>
                <p className="sv-muted text-sm">Skipping does not charge the customer.</p>
                <button className="sv-btn sv-btn-primary w-full" onClick={() => post({ action: 'skip' })}>Skip visit</button>
              </>
            )}
            {mode === 'assign' && (
              <>
                <input className="sv-input" value={crew} onChange={(e) => setCrew(e.target.value)} placeholder="Crew name" />
                <button className="sv-btn sv-btn-primary w-full" onClick={() => post({ action: 'assign', assignedTo: crew })}>Save crew</button>
              </>
            )}
            {error && <p className="sv-error">{error}</p>}
            <button className="sv-btn sv-btn-secondary w-full" onClick={() => setMode(null)}>Close</button>
          </div>
        </div>
      )}
      {error && !mode && <p className="sv-error">{error}</p>}
      {sheet && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="sv-card w-full max-w-md space-y-3">
            <h2 className="text-xl font-bold">On the way</h2>
            <div className="grid grid-cols-2 gap-2">
              {[15, 30, 45].map((value) => (
                <button key={value} className="sv-btn sv-btn-secondary" disabled={busy} onClick={() => send(value)}>{value} min</button>
              ))}
              <button className="sv-btn sv-btn-secondary" disabled={busy} onClick={() => send(null)}>No estimate</button>
            </div>
            <button className="sv-btn sv-btn-secondary w-full" onClick={() => setSheet(false)}>Close</button>
          </div>
        </div>
      )}
    </div>
  )
}
