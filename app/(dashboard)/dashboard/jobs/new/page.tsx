'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import CustomerPick, { ServicePick, customerName } from '@/components/ui/CustomerPick'
import CardLinkShare from '@/components/ui/CardLinkShare'
import MarkPaidForm from '@/components/ui/MarkPaidForm'
import PayoutsSheet from '@/components/ui/PayoutsSheet'
import OnboardingTip from '@/components/OnboardingTip'

export default function NewJobPage() {
  const supabase = createClient()
  const [customers, setCustomers] = useState<any[]>([])
  const [services, setServices] = useState<any[]>([])
  const [selectedCustomer, setSelectedCustomer] = useState<any>(null)
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [prices, setPrices] = useState<Record<string, number>>({})
  const [crewMember, setCrewMember] = useState('')
  const [notes, setNotes] = useState('')
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [charging, setCharging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<any>(null)
  const chargeKeyRef = useRef<string | null>(null)
  const [openJobId, setOpenJobId] = useState<string | null>(null)
  const [cardLink, setCardLink] = useState<string | null>(null)
  const [showPaidForm, setShowPaidForm] = useState(false)
  const [paidNote, setPaidNote] = useState<string | null>(null)
  const [payoutSheet, setPayoutSheet] = useState<'PAYOUTS_NOT_CONNECTED' | 'PAYOUTS_PENDING' | null>(null)

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase
        .from('team_members')
        .select('full_name, service_companies(id)')
        .eq('user_id', user.id)
        .single()
      if (!member) return
      const bizId = (member.service_companies as any).id
      setCrewMember(member.full_name)
      const [{ data: custs }, { data: svcs }] = await Promise.all([
        supabase.from('customers').select('*').eq('business_id', bizId).order('full_name'),
        supabase.from('services').select('*').eq('business_id', bizId).eq('active', true).order('sort_order'),
      ])
      setCustomers(custs || [])
      setServices(svcs || [])
      setLoading(false)
    }
    load()
  }, [])

  async function chooseCustomer(next: any) {
    setSelectedCustomer(next)
    setPicked({})
    const res = await fetch(`/api/pricing?customerId=${next.id}`)
    const data = await res.json()
    const map: Record<string, number> = {}
    for (const row of data.prices || []) map[row.serviceId] = Number(row.price)
    setPrices(map)
  }

  const lines = services.filter((service) => picked[service.id]).map((service) => ({
    serviceId: service.id,
    name: service.name,
    price: String(prices[service.id] ?? service.default_price ?? 0),
  }))
  const isManualPayment = selectedCustomer?.payment_method === 'cash_check' || selectedCustomer?.payment_method === 'invoice'
  const total = lines.reduce((sum, item) => sum + (parseFloat(item.price) || 0), 0)
  const cardActive = selectedCustomer?.card_status === 'active' || selectedCustomer?.card_status === 'authorized'
  const canCharge = isManualPayment || cardActive

  async function finishJob(payOffline = false) {
    if (!selectedCustomer) { setError('Choose a customer first.'); return null }
    if (lines.length === 0) { setError('Choose at least one service.'); return null }
    setCharging(true)
    setError(null)
    if (!chargeKeyRef.current) chargeKeyRef.current = crypto.randomUUID()
    try {
      const res = await fetch('/api/jobs/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: selectedCustomer.id,
          services: lines,
          crewMember,
          notes,
          payOffline,
          idempotencyKey: chargeKeyRef.current,
        }),
      })
      const data = await res.json()
      if (data.code === 'PAYOUTS_NOT_CONNECTED' || data.code === 'PAYOUTS_PENDING') {
        setPayoutSheet(data.code)
        return null
      }
      if (!res.ok) throw new Error(data.error || 'Could not finish that job.')
      chargeKeyRef.current = null
      return data
    } catch (err: any) {
      setError(err.message)
      return null
    } finally {
      setCharging(false)
    }
  }

  async function handleCharge() {
    const data = await finishJob(false)
    if (data) setSuccess(data)
  }

  async function ensureOpenJob() {
    if (openJobId) return openJobId
    const data = await finishJob(true)
    if (!data?.jobId) return null
    setOpenJobId(data.jobId)
    return data.jobId as string
  }

  async function showQr() {
    const jobId = await ensureOpenJob()
    if (!jobId) return
    const res = await fetch('/api/jobs/pay-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId }),
    })
    const data = await res.json()
    if (!res.ok) setError(data.error || 'Could not make a card code.')
    else setCardLink(data.url)
  }

  async function startMarkPaid() {
    const jobId = await ensureOpenJob()
    if (jobId) setShowPaidForm(true)
  }

  async function collectLater() {
    const data = openJobId ? { jobId: openJobId, amount: total.toFixed(2), manual: true } : await finishJob(true)
    if (data) setSuccess({ ...data, collectLater: true })
  }

  useEffect(() => {
    if (!openJobId) return
    const timer = setInterval(async () => {
      const res = await fetch(`/api/jobs/${openJobId}/card-status`)
      const data = await res.json()
      if (data.paid) setPaidNote(`Paid $${total.toFixed(2)}`)
    }, 2000)
    return () => clearInterval(timer)
  }, [openJobId, total])

  if (loading) return <div className="sv-page sv-muted">Loading…</div>

  if (success) {
    return (
      <div className="sv-page space-y-4">
        <h1 className="sv-title">{success.collectLater ? 'Job done' : isManualPayment ? 'Job done' : 'Charged'}</h1>
        <div className="sv-card space-y-2">
          <p className="text-3xl font-bold">${Number(success.amount || total).toFixed(2)}</p>
          {success.collectLater && <p>Collect later. This job is finished and not paid yet.</p>}
          <p>{customerName(selectedCustomer || {})}</p>
          {lines.map((item) => (
            <div key={item.serviceId} className="flex justify-between text-sm">
              <span>{item.name}</span>
              <span>${parseFloat(item.price).toFixed(2)}</span>
            </div>
          ))}
        </div>
        <button className="sv-btn sv-btn-secondary w-full" onClick={() => {
          setSuccess(null)
          setSelectedCustomer(null)
          setPicked({})
          setNotes('')
          setOpenJobId(null)
          setCardLink(null)
          setShowPaidForm(false)
          setPaidNote(null)
        }}>Mark another job done</button>
        <Link href="/dashboard/jobs" className="sv-btn sv-btn-primary w-full">Jobs</Link>
      </div>
    )
  }

  return (
    <div className="sv-page space-y-4">
      <Link href="/dashboard/jobs" className="text-sm sv-muted">Jobs</Link>
      <h1 className="sv-title">Mark job done</h1>
      <OnboardingTip />
      {payoutSheet && <PayoutsSheet code={payoutSheet} returnTo="/dashboard/jobs/new" onClose={() => setPayoutSheet(null)} />}
      {customers.length === 0 ? (
        <div className="sv-card space-y-3">
          <p>No customers yet.</p>
          <Link href="/dashboard/customers/new" className="sv-btn sv-btn-primary">Add a customer</Link>
        </div>
      ) : (
        <CustomerPick customers={customers} selectedId={selectedCustomer?.id} onPick={chooseCustomer} />
      )}
      {selectedCustomer && (
        <ServicePick
          services={services}
          prices={prices}
          picked={picked}
          onToggle={(service) => setPicked((prev) => ({ ...prev, [service.id]: !prev[service.id] }))}
        />
      )}
      {selectedCustomer && (
        <div className="sv-card space-y-3">
          <button type="button" className="text-sm underline" onClick={() => setMore((value) => !value)}>
            Crew and notes
          </button>
          {more && (
            <>
              <label className="block text-sm">Crew
                <input className="sv-input mt-1" value={crewMember} onChange={(e) => setCrewMember(e.target.value)} />
              </label>
              <label className="block text-sm">Notes
                <textarea className="sv-input mt-1 py-3" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </label>
            </>
          )}
        </div>
      )}
      {selectedCustomer && canCharge && (
        <div className="sv-action space-y-2">
          {error && <p className="sv-error">{error}</p>}
          <div className="flex justify-between font-semibold">
            <span>Total</span>
            <span>${total.toFixed(2)}</span>
          </div>
          <button className="sv-btn sv-btn-primary w-full" disabled={charging || total === 0} onClick={handleCharge}>
            {charging ? 'Working…' : isManualPayment ? `Mark done · $${total.toFixed(2)}` : `Charge $${total.toFixed(2)}`}
          </button>
        </div>
      )}
      {selectedCustomer && !canCharge && (
        <div className="sv-card space-y-3">
          <p>No card saved for this customer. Choose how to collect.</p>
          {error && <p className="sv-error">{error}</p>}
          {paidNote && <p className="font-semibold">{paidNote}</p>}
          <div className="flex justify-between font-semibold">
            <span>Total</span>
            <span>${total.toFixed(2)}</span>
          </div>
          {!paidNote && (
            <>
              <button className="sv-btn sv-btn-primary w-full" disabled={charging || total === 0} onClick={showQr}>Show QR code</button>
              {cardLink && <CardLinkShare url={cardLink} />}
              <button className="sv-btn sv-btn-secondary w-full" disabled={charging || total === 0} onClick={startMarkPaid}>Mark as paid</button>
              {showPaidForm && openJobId && (
                <MarkPaidForm jobId={openJobId} remaining={total} onDone={() => setPaidNote(`Paid $${total.toFixed(2)}`)} />
              )}
              <button className="sv-btn sv-btn-secondary w-full" disabled={charging || total === 0} onClick={collectLater}>Finish, collect later</button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
