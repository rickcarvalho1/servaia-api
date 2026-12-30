'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function VisitActions({ jobId, seriesId, assignedTo }: { jobId: string; seriesId?: string | null; assignedTo?: string | null }) {
  const router = useRouter()
  const [mode, setMode] = useState<'move' | 'assign' | null>(null)
  const [scope, setScope] = useState<'one' | 'future'>('one')
  const [day, setDay] = useState('')
  const [time, setTime] = useState('08:00')
  const [crew, setCrew] = useState(assignedTo || '')
  const [minutes, setMinutes] = useState<number | ''>('')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function post(body: object) {
    setError(null)
    const res = await fetch('/api/jobs/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId, scope, ...body }),
    })
    const data = await res.json()
    if (!res.ok) setError(data.error || 'Could not update that visit.')
    else router.refresh()
  }

  async function onTheWay() {
    setError(null)
    const res = await fetch('/api/jobs/on-the-way', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId, minutes: minutes || null }),
    })
    const data = await res.json()
    if (!res.ok) setError(data.error || 'Could not send that message.')
    else setMessage(data.already ? `Already sent. ${data.body}` : data.body)
  }

  return (
    <div className="sv-card space-y-3">
      {seriesId && (
        <div className="flex gap-2">
          <button className={`sv-btn ${scope === 'one' ? 'sv-btn-primary' : 'sv-btn-secondary'}`} onClick={() => setScope('one')}>Just this visit</button>
          <button className={`sv-btn ${scope === 'future' ? 'sv-btn-primary' : 'sv-btn-secondary'}`} onClick={() => setScope('future')}>This and future visits</button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button className="sv-btn sv-btn-secondary" onClick={() => setMode('move')}>Move</button>
        <button className="sv-btn sv-btn-secondary" onClick={() => post({ action: 'skip' })}>Skip</button>
        <button className="sv-btn sv-btn-secondary" onClick={() => setMode('assign')}>Assign crew</button>
        {seriesId && <button className="sv-btn sv-btn-secondary" onClick={() => post({ action: 'series', status: 'paused' })}>Pause series</button>}
        {seriesId && <button className="sv-btn sv-btn-secondary" onClick={() => post({ action: 'series', status: 'active' })}>Resume series</button>}
        {seriesId && <button className="sv-btn sv-btn-secondary" onClick={() => post({ action: 'series', status: 'stopped' })}>Stop series</button>}
      </div>
      {mode === 'move' && (
        <div className="space-y-2">
          <input className="sv-input" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          <input className="sv-input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          <button className="sv-btn sv-btn-primary w-full" onClick={() => post({ action: 'move', day, time })}>Save move</button>
        </div>
      )}
      {mode === 'assign' && (
        <div className="space-y-2">
          <input className="sv-input" value={crew} onChange={(e) => setCrew(e.target.value)} placeholder="Crew name" />
          <button className="sv-btn sv-btn-primary w-full" onClick={() => post({ action: 'assign', assignedTo: crew })}>Save crew</button>
        </div>
      )}
      <div className="space-y-2">
        <div className="flex gap-2">
          {[15, 30, 45].map((value) => (
            <button key={value} className={`sv-btn ${minutes === value ? 'sv-btn-primary' : 'sv-btn-secondary'}`} onClick={() => setMinutes(value)}>{value} min</button>
          ))}
        </div>
        <button className="sv-btn sv-btn-primary w-full" onClick={onTheWay}>On the way</button>
      </div>
      {message && <p className="text-sm">{message}</p>}
      {error && <p className="sv-error">{error}</p>}
    </div>
  )
}
