'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import ServaiaLogo from '@/components/ui/ServaiaLogo'
import MarkPaidForm from '@/components/ui/MarkPaidForm'
import CardLinkShare from '@/components/ui/CardLinkShare'
import { remainingBalance } from '@/lib/offline-payments'
import CancelJobSheet from '@/components/ui/CancelJobSheet'

export default function CrewPage() {
  const supabase = useMemo(() => createClient(), [])
  const [jobs, setJobs] = useState<any[]>([])
  const [selected, setSelected] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [cardLink, setCardLink] = useState<string | null>(null)
  const [cardSaved, setCardSaved] = useState(false)
  const [paidLabel, setPaidLabel] = useState<string | null>(null)
  const [showPaidForm, setShowPaidForm] = useState(false)
  const [timeZone, setTimeZone] = useState('America/New_York')

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { data: member } = await supabase.from('team_members').select('full_name, service_companies(id)').eq('user_id', user.id).single()
    const bizId = (member?.service_companies as any)?.id
    const zoneRes = await fetch('/api/timezone')
    const zone = zoneRes.ok ? await zoneRes.json() : { today: new Date().toISOString().slice(0, 10), timeZone: 'America/New_York' }
    const today = zone.today
    if (zone.timeZone) setTimeZone(zone.timeZone)
    const { zonedDayRange } = await import('@/lib/timezone')
    const range = zonedDayRange(today, zone.timeZone || timeZone)
    const { data } = await supabase.from('payments').select('id, scheduled_for, assigned_to, amount, amount_received, payment_status, customers(full_name, address, card_status, payment_method), job_services(name, price_charged)').eq('business_id', bizId).eq('job_status', 'scheduled').gte('scheduled_for', range.start).lt('scheduled_for', range.end)
    setJobs(data || [])
  }, [supabase])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!selected) return
    const timer = setInterval(async () => {
      const res = await fetch(`/api/jobs/${selected.id}/card-status`)
      const data = await res.json()
      if (data.cardSaved) setCardSaved(true)
      if (data.paid) setPaidLabel(`Paid $${Number(selected.amount || 0).toFixed(2)}`)
      if (data.paymentStatus === 'processing') setPaidLabel('Processing')
      if (data.paymentStatus === 'failed') setError('The card was declined. The job is not paid.')
    }, 2000)
    return () => clearInterval(timer)
  }, [selected])

  async function showCardLink() {
    const res = await fetch('/api/jobs/pay-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: selected.id }),
    })
    const data = await res.json()
    if (!res.ok) setError(data.error || 'Could not make a card code.')
    else setCardLink(data.url)
  }

  async function jobDone() {
    if (!selected || busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/jobs/complete-scheduled', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: selected.id }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not finish the job. If the signal dropped, tap again. It will not charge twice.')
      if (data.crewNotice) setResult(data.crewNotice)
      else if (data.paymentStatus === 'processing') setPaidLabel('Processing')
      else if (data.manual) setResult('Job done. Not paid yet.')
      else setPaidLabel(`Paid $${data.amount}`)
      await load()
    } catch (err: any) {
      setError(err.message || 'No signal. The job was not marked done. Try again when you have signal.')
    } finally {
      setBusy(false)
    }
  }

  if (selected) {
    const total = (selected.job_services || []).reduce((sum: number, line: any) => sum + Number(line.price_charged || 0), 0)
    const hasCard = cardSaved || selected.customers?.card_status === 'active' || selected.customers?.card_status === 'authorized'
    const cashCustomer = selected.customers?.payment_method === 'cash_check' || selected.customers?.payment_method === 'invoice'
    const paid = Boolean(paidLabel && paidLabel.startsWith('Paid'))
    return (
      <div className="sv-page space-y-4">
        <button className="text-sm" onClick={() => { setSelected(null); setResult(null); setCardLink(null); setShowPaidForm(false); setPaidLabel(null) }}>Back</button>
        {paid ? (
          <div className="sv-card space-y-4 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#e8f5ee] text-3xl text-[var(--accent)]">✓</div>
            <p className="text-3xl font-bold">{paidLabel}</p>
            <p>{selected.customers?.full_name}</p>
            <button className="sv-btn sv-btn-primary w-full" onClick={() => { setSelected(null); setResult(null); setCardLink(null); setShowPaidForm(false); setPaidLabel(null); load() }}>Next job</button>
          </div>
        ) : (
          <>
        <h1 className="sv-title">{selected.customers?.full_name}</h1>
        <p className="text-lg">{selected.customers?.address}</p>
        <p className="text-3xl font-bold">${total.toFixed(2)}</p>
        {hasCard && <p>Card saved</p>}
        {paidLabel && <p className="text-2xl font-bold">{paidLabel}</p>}
        {error && <p className="sv-error">{error}</p>}
        {result && <p className="font-semibold">{result}</p>}

        {!paidLabel && !hasCard && !cashCustomer && (
          <div className="sv-card space-y-3">
            <p>No card saved. Job Done will not charge a card until one is saved.</p>
            {!cardLink && <button className="sv-btn sv-btn-primary w-full min-h-16 text-xl" onClick={showCardLink}>Show card code</button>}
            {cardLink && <CardLinkShare url={cardLink} />}
          </div>
        )}

        {!paidLabel && (
          <button className="sv-btn sv-btn-secondary w-full" onClick={async () => {
            const res = await fetch('/api/jobs/on-the-way', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jobId: selected.id, minutes: 30 }) })
            const data = await res.json()
            if (!res.ok) setError(data.error || 'Could not send that message.')
            else setResult(data.body)
          }}>On the way</button>
        )}
        {!paidLabel && (hasCard || cashCustomer) && (
          <button className="sv-btn sv-btn-primary w-full min-h-16 text-xl" disabled={busy} onClick={jobDone}>
            {busy ? 'Working…' : cashCustomer ? 'Job Done' : 'Job Done'}
          </button>
        )}
        {!paidLabel && hasCard && <p className="sv-muted text-sm">Job Done charges the saved card.</p>}
        {!paidLabel && cashCustomer && <p className="sv-muted text-sm">Job Done marks the work finished. It does not charge a card.</p>}

        {!paidLabel && <CancelJobSheet jobId={selected.id} onDone={() => { setResult('Visit cancelled'); load() }} />}
        {!paidLabel && (
          <button className="sv-btn sv-btn-secondary w-full" onClick={() => setShowPaidForm(true)}>Paid another way</button>
        )}
        {showPaidForm && !paidLabel && (
          <MarkPaidForm
            jobId={selected.id}
            remaining={remainingBalance({ amount: total, amount_received: selected.amount_received, payment_status: selected.payment_status || 'unpaid' })}
            compact
            onDone={() => setPaidLabel(`Paid $${total.toFixed(2)}`)}
          />
        )}
          </>
        )}
      </div>
    )
  }

  return (
    <div className="sv-page space-y-3">
      <ServaiaLogo />
      <h1 className="sv-title">Today</h1>
      {jobs.length === 0 && <p className="sv-empty">No jobs today.</p>}
      {jobs.map((job) => (
        <button key={job.id} className="sv-card w-full text-left" onClick={() => { setSelected(job); setCardSaved(false); setPaidLabel(null); setShowPaidForm(false) }}>
          <p className="font-semibold text-lg">{job.customers?.full_name}</p>
          <p>{job.scheduled_for ? new Date(job.scheduled_for).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone }) : ''} · {(job.job_services || []).map((line: any) => line.name).join(', ')}</p>
          <p className="sv-muted text-sm">{job.payment_status === 'paid' || job.payment_status === 'charged' ? 'Paid' : 'Not paid'}</p>
        </button>
      ))}
    </div>
  )
}
