'use client'

import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import MarkPaidForm from '@/components/ui/MarkPaidForm'
import NeedsReviewCard from '@/components/ui/NeedsReviewCard'
import CardLinkShare from '@/components/ui/CardLinkShare'
import CustomerForm, { type CustomerFormValues } from '@/components/ui/CustomerForm'
import { collectionLabel, remainingBalance } from '@/lib/offline-payments'
import { customerCardLabel } from '@/lib/customer-contact'

export default function CustomerDetailPage() {
  const params = useParams()
  const customerId = params.id as string
  const supabase = createClient()
  const [customer, setCustomer] = useState<any>(null)
  const [prices, setPrices] = useState<any[]>([])
  const [jobs, setJobs] = useState<any[]>([])
  const [services, setServices] = useState<any[]>([])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [cardLink, setCardLink] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [sending, setSending] = useState(false)

  const load = useCallback(async () => {
    const { data } = await supabase.from('customers').select('*').eq('id', customerId).single()
    setCustomer(data)
    const priceRes = await fetch(`/api/customers/${customerId}/prices`)
    const priceData = await priceRes.json()
    setPrices(priceData.prices || [])
    const { data: jobRows } = await supabase.from('payments').select('id, amount, amount_received, amount_refunded, payment_status, completed_at, created_at, job_services(name)').eq('customer_id', customerId).order('created_at', { ascending: false })
    setJobs(jobRows || [])
    if (data?.business_id) {
      const { data: serviceRows } = await supabase.from('services').select('id, name, default_price').eq('business_id', data.business_id).eq('active', true).order('sort_order')
      setServices(serviceRows || [])
    }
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

  async function resendCardLink() {
    setSending(true)
    setError(null)
    const res = await fetch(`/api/customers/${customerId}/card-link-email`, { method: 'POST' })
    const data = await res.json()
    setSending(false)
    if (!res.ok) setError(data.error || 'Could not email the card link.')
    else {
      setNotice(data.message || 'Card link emailed.')
      load()
    }
  }

  async function saveCustomer(values: CustomerFormValues) {
    setSaving(true)
    setError(null)
    const res = await fetch(`/api/customers/${customerId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values),
    })
    const data = await res.json()
    setSaving(false)
    if (!res.ok) {
      setError(data.error || 'Could not save that customer.')
      return
    }
    setEditing(false)
    setNotice('Customer saved.')
    load()
  }

  if (!customer) return <div className="sv-page sv-muted">Loading…</div>
  const total = jobs.reduce((sum, job) => {
    const received = ['charged', 'succeeded', 'paid', 'partial', 'refunded'].includes(job.payment_status) ? Number(job.amount_received || job.amount || 0) : 0
    const refunded = job.payment_status === 'refunded' ? Number(job.amount_refunded || job.amount || 0) : Number(job.amount_refunded || 0)
    return sum + Math.max(0, received - refunded)
  }, 0)
  const cardSaved = customer.card_status === 'active' || customer.card_status === 'authorized'
  const cardCustomer = (customer.payment_method || 'card') === 'card'

  return (
    <div className="sv-page space-y-5">
      <Link href="/dashboard/customers" className="text-sm sv-muted">Customers</Link>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="sv-title">{customer.full_name || customer.name}</h1>
          <p className="sv-muted">{customer.email || 'No email on file'}</p>
          <p className="sv-muted text-sm">{customer.phone || 'No phone'}{customer.address ? ` · ${customer.address}` : ''}</p>
        </div>
        <button type="button" className="text-sm underline" onClick={() => setEditing((value) => !value)}>
          {editing ? 'Close' : 'Edit'}
        </button>
      </div>
      {!customer.email && (
        <p className="sv-error">This customer has no email. Add one so receipts, quotes, and the card link can be sent.</p>
      )}
      {notice && <p className="sv-card text-sm">{notice}</p>}
      {editing && (
        <CustomerForm
          initial={{
            full_name: customer.full_name || customer.name || '',
            phone: customer.phone || '',
            email: customer.email || '',
            address: customer.address || '',
            notes: customer.notes || '',
            payment_method: customer.payment_method || 'card',
          }}
          services={services}
          submitLabel="Save customer"
          saving={saving}
          error={error}
          onSubmit={saveCustomer}
        />
      )}
      <div className="sv-card">
        <p className="sv-muted text-sm">Net paid</p>
        <p className="text-3xl font-bold">${total.toFixed(2)}</p>
      </div>

      <div className="sv-card space-y-3">
        <h2 className="font-semibold">Card</h2>
        <p className="font-semibold">{customerCardLabel(customer)}</p>
        {customer.card_link_sent_at && customer.card_link_email && !cardSaved && (
          <p className="sv-muted text-sm">Card link emailed to {customer.card_link_email}</p>
        )}
        <p>Standing tip: {customer.standing_tip_cents ? `$${Number(customer.standing_tip_cents / 100).toFixed(2)}` : customer.standing_tip_percent ? `${customer.standing_tip_percent}%` : 'None'}</p>
        {(customer.standing_tip_percent || customer.standing_tip_cents) && (
          <button className="text-sm underline" onClick={async () => {
            await supabase.from('customers').update({ standing_tip_percent: null, standing_tip_cents: null }).eq('id', customerId)
            load()
          }}>Clear standing tip</button>
        )}
        {cardCustomer && !cardSaved && (
          <>
            <button className="sv-btn sv-btn-primary w-full" disabled={sending} onClick={resendCardLink}>
              {sending ? 'Sending…' : customer.card_link_sent_at ? 'Resend card link' : 'Email card link'}
            </button>
            <button className="sv-btn sv-btn-secondary w-full" onClick={makeCardLink}>Show card code</button>
            <p className="sv-muted text-sm">Use the card code if the customer is with you.</p>
          </>
        )}
        {cardLink && <CardLinkShare url={cardLink} />}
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
        {error && !editing && <p className="sv-error">{error}</p>}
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
