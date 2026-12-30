'use client'

import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import MarkPaidForm from '@/components/ui/MarkPaidForm'
import NeedsReviewCard from '@/components/ui/NeedsReviewCard'
import { collectionLabel, remainingBalance } from '@/lib/offline-payments'

export default function CustomerDetailPage() {
  const params = useParams()
  const customerId = params.id as string
  const supabase = createClient()
  const [customer, setCustomer] = useState<any>(null)
  const [prices, setPrices] = useState<any[]>([])
  const [jobs, setJobs] = useState<any[]>([])
  const [error, setError] = useState<string | null>(null)
  const [cardLink, setCardLink] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data } = await supabase.from('customers').select('*').eq('id', customerId).single()
    setCustomer(data)
    const priceRes = await fetch(`/api/customers/${customerId}/prices`)
    const priceData = await priceRes.json()
    setPrices(priceData.prices || [])
    const { data: jobRows } = await supabase.from('payments').select('id, amount, amount_received, amount_refunded, payment_status, completed_at, created_at, job_services(name)').eq('customer_id', customerId).order('created_at', { ascending: false })
    setJobs(jobRows || [])
  }, [customerId, supabase])

  useEffect(() => {
    load()
    const timer = setInterval(load, 3000)
    return () => clearInterval(timer)
  }, [load])

  async function savePrice(serviceId: string, value: string) {
    const res = await fetch(`/api/customers/${customerId}/prices`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serviceId, price: Number(value) }),
    })
    const data = await res.json()
    if (!res.ok) setError(data.error || 'Could not save that price. The old price is still there.')
    else {
      setError(null)
      setPrices(data.prices || [])
    }
  }

  async function resetPrice(serviceId: string) {
    const res = await fetch(`/api/customers/${customerId}/prices`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serviceId, reset: true }),
    })
    const data = await res.json()
    if (!res.ok) setError(data.error)
    else setPrices(data.prices || [])
  }

  async function makeCardLink() {
    const res = await fetch('/api/auth/card-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customerId }),
    })
    const data = await res.json()
    if (!res.ok) setError(data.error || 'Could not make a card link.')
    else setCardLink(data.url)
  }

  if (!customer) return <div className="sv-page sv-muted">Loading…</div>
  const total = jobs.reduce((sum, job) => {
    const received = ['charged', 'succeeded', 'paid', 'partial', 'refunded'].includes(job.payment_status) ? Number(job.amount_received || job.amount || 0) : 0
    const refunded = job.payment_status === 'refunded' ? Number(job.amount_refunded || job.amount || 0) : Number(job.amount_refunded || 0)
    return sum + Math.max(0, received - refunded)
  }, 0)

  return (
    <div className="sv-page space-y-5">
      <Link href="/dashboard/customers" className="text-sm sv-muted">Customers</Link>
      <h1 className="sv-title">{customer.full_name || customer.name}</h1>
      <p className="sv-muted">{customer.address || customer.phone}</p>
      <div className="sv-card">
        <p className="sv-muted text-sm">Net paid</p>
        <p className="text-3xl font-bold">${total.toFixed(2)}</p>
      </div>

      <div className="sv-card space-y-3">
        <h2 className="font-semibold">Card</h2>
        <p>{customer.card_status === 'active' || customer.card_status === 'authorized' ? 'Card saved' : 'No card yet'}</p>
        <p>Standing tip: {customer.standing_tip_cents ? `$${Number(customer.standing_tip_cents / 100).toFixed(2)}` : customer.standing_tip_percent ? `${customer.standing_tip_percent}%` : 'None'}</p>
        {(customer.standing_tip_percent || customer.standing_tip_cents) && (
          <button className="text-sm underline" onClick={async () => {
            await supabase.from('customers').update({ standing_tip_percent: null, standing_tip_cents: null }).eq('id', customerId)
            load()
          }}>Clear standing tip</button>
        )}
        <button className="sv-btn sv-btn-primary" onClick={makeCardLink}>Show card link</button>
        {cardLink && <p className="break-all text-sm">{cardLink}</p>}
      </div>

      <div className="sv-card space-y-3">
        <h2 className="font-semibold">Prices</h2>
        <p className="sv-muted text-sm">Tap a price, type, and it saves.</p>
        {prices.map((row) => (
          <div key={row.serviceId} className="flex items-center gap-3">
            <span className="flex-1">{row.name}{row.isCustom ? ' · Custom' : ''}</span>
            <input
              className="sv-input w-28"
              defaultValue={row.price}
              onBlur={(e) => savePrice(row.serviceId, e.target.value)}
            />
            {row.isCustom && <button className="text-sm underline" onClick={() => resetPrice(row.serviceId)}>Use default</button>}
          </div>
        ))}
        {error && <p className="sv-error">{error}</p>}
      </div>

      <div className="sv-card space-y-3">
        <h2 className="font-semibold">Jobs</h2>
        {jobs.map((job) => (
          <div key={job.id} className="border-t border-[var(--line)] pt-3">
            <Link href={`/dashboard/jobs/${job.id}`} className="flex justify-between">
              <span>{job.job_services?.map((s: any) => s.name).join(', ') || 'Job'}</span>
              <span>{collectionLabel(job)}</span>
            </Link>
            {job.payment_status === 'needs_review' && (
              <div className="mt-3">
                <NeedsReviewCard jobId={job.id} onDone={load} />
              </div>
            )}
            {['unpaid', 'partial'].includes(job.payment_status) && (
              <div className="mt-3">
                <MarkPaidForm jobId={job.id} remaining={remainingBalance(job)} onDone={load} />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
