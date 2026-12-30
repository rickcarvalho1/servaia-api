'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import MarkPaidForm from '@/components/ui/MarkPaidForm'
import { remainingBalance } from '@/lib/offline-payments'

export default function CrewPage() {
  const supabase = useMemo(() => createClient(), [])
  const [jobs, setJobs] = useState<any[]>([])
  const [selected, setSelected] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [cardLink, setCardLink] = useState<string | null>(null)
  const [cardSaved, setCardSaved] = useState(false)
  const [paid, setPaid] = useState(false)

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { data: member } = await supabase.from('team_members').select('full_name, service_companies(id)').eq('user_id', user.id).single()
    const bizId = (member?.service_companies as any)?.id
    const today = new Date().toISOString().slice(0, 10)
    const { data } = await supabase.from('payments').select('id, scheduled_for, assigned_to, amount, amount_received, payment_status, customers(full_name, address, card_status, payment_method), job_services(name, price_charged)').eq('business_id', bizId).eq('job_status', 'scheduled').gte('scheduled_for', `${today}T00:00:00`).lte('scheduled_for', `${today}T23:59:59`)
    setJobs(data || [])
  }, [supabase])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!selected) return
    const timer = setInterval(async () => {
      const res = await fetch(`/api/jobs/${selected.id}/card-status`)
      const data = await res.json()
      if (data.cardSaved) setCardSaved(true)
      if (data.paid) setPaid(true)
    }, 2500)
    return () => clearInterval(timer)
  }, [selected])

  async function showCardLink() {
    const res = await fetch('/api/auth/card-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: selected.id }),
    })
    const data = await res.json()
    if (!res.ok) setError(data.error || 'Could not make a card link.')
    else setCardLink(data.url)
  }

  async function jobDone(payOffline = false) {
    if (!selected || busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/jobs/complete-scheduled', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: selected.id, payOffline }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not finish the job. If the signal dropped, tap again. It will not charge twice.')
      setResult(data.manual || payOffline ? 'Job done. Mark it paid when you have the money.' : 'Paid')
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
    return (
      <div className="sv-page space-y-4">
        <button className="text-sm" onClick={() => { setSelected(null); setResult(null); setCardLink(null) }}>Back</button>
        <h1 className="sv-title">{selected.customers?.full_name}</h1>
        <p className="text-lg">{selected.customers?.address}</p>
        <p className="text-3xl font-bold">${total.toFixed(2)}</p>
        {!hasCard && selected.customers?.payment_method === 'card' && (
          <div className="sv-card space-y-3">
            <p>No card yet. Show this code so they can type the card on their phone.</p>
            <button className="sv-btn sv-btn-primary w-full" onClick={showCardLink}>Show card code</button>
            {cardLink && (
              <div className="space-y-2">
                <p className="break-all text-sm">{cardLink}</p>
                <p className="text-sm">Ask the customer to open this link on their phone. They type the card there. You never see the card number.</p>
                <p>{cardSaved ? 'Card saved' : 'Waiting for the card…'}</p>
              </div>
            )}
          </div>
        )}
        {hasCard && <p>Card saved</p>}
        {paid && <p>Paid</p>}
        {error && <p className="sv-error">{error}</p>}
        {result && <p className="font-semibold">{result}</p>}
        <button className="sv-btn sv-btn-primary w-full min-h-16 text-xl" disabled={busy} onClick={() => jobDone(false)}>
          {busy ? 'Working…' : 'Job Done'}
        </button>
        <button className="sv-btn sv-btn-secondary w-full" disabled={busy} onClick={() => jobDone(true)}>Pay by cash or check</button>
        <MarkPaidForm jobId={selected.id} remaining={remainingBalance({ amount: total, amount_received: selected.amount_received, payment_status: selected.payment_status })} onDone={() => setResult('Paid')} />
        <p className="sv-muted text-sm">Or leave it unpaid for now.</p>
      </div>
    )
  }

  return (
    <div className="sv-page space-y-3">
      <h1 className="sv-title">Today</h1>
      {jobs.length === 0 && <p className="sv-empty">No jobs today.</p>}
      {jobs.map((job) => (
        <button key={job.id} className="sv-card w-full text-left" onClick={() => { setSelected(job); setCardSaved(false); setPaid(false) }}>
          <p className="font-semibold text-lg">{job.customers?.full_name}</p>
          <p>{job.customers?.address}</p>
        </button>
      ))}
    </div>
  )
}
