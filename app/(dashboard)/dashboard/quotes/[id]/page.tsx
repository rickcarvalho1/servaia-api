'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import CardLinkShare from '@/components/ui/CardLinkShare'

function money(cents: number) {
  return `$${(Number(cents || 0) / 100).toFixed(2)}`
}

export default function QuoteDetailPage() {
  const params = useParams()
  const quoteId = params.id as string
  const [quote, setQuote] = useState<any>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmRefund, setConfirmRefund] = useState(false)
  const [quoteUrl, setQuoteUrl] = useState('')

  async function load() {
    const res = await fetch(`/api/quotes/${quoteId}`)
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'Quote not found')
      return
    }
    setQuote(data.quote)
  }

  useEffect(() => {
    load()
  }, [quoteId])

  async function send() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const res = await fetch(`/api/quotes/${quoteId}/send`, { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not send quote')
      setMessage(data.message)
      if (data.quoteUrl) setQuoteUrl(data.quoteUrl)
      await load()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function refundDeposit() {
    setBusy(true)
    setError('')
    try {
      const res = await fetch(`/api/quotes/${quoteId}/refund-deposit`, { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not refund deposit')
      setMessage('Deposit refunded.')
      await load()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (!quote && !error) return <div className="sv-page sv-muted">Loading quote…</div>
  if (!quote) return <div className="sv-page sv-error">{error}</div>

  const locked = quote.status !== 'draft'
  const lines = quote.quote_line_items || []
  const customer = quote.customers || {}

  return (
    <div className="sv-page space-y-4">
      <Link href="/dashboard/quotes" className="text-sm sv-muted">Quotes</Link>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="sv-title">{customer.full_name || customer.name || 'Quote'}</h1>
          <p className="sv-muted text-sm capitalize mt-1">{quote.status}{locked ? ' · locked' : ''}</p>
        </div>
        <div className="text-2xl font-bold">{money(quote.total_cents)}</div>
      </div>

      {error && <p className="sv-error">{error}</p>}
      {message && <p className="sv-card text-sm break-all">{message}</p>}
      {quoteUrl && <div className="sv-card"><CardLinkShare url={quoteUrl} text={`Review your quote here: ${quoteUrl}`} /></div>}

      <div className="sv-card space-y-3">
        {lines.map((line: any) => (
          <div key={line.id} className="flex justify-between text-sm">
            <span>{line.description}{Number(line.quantity) !== 1 ? ` × ${line.quantity}` : ''}</span>
            <span>{money(Math.round(Number(line.quantity) * line.unit_price_cents))}</span>
          </div>
        ))}
        {Number(quote.deposit_cents) > 0 && (
          <>
            <div className="border-t border-[var(--line)] pt-3 flex justify-between text-sm">
              <span>Deposit</span>
              <span>{money(quote.deposit_cents)} · {quote.deposit_status}</span>
            </div>
            <div className="flex justify-between text-sm font-semibold">
              <span>Remaining after deposit</span>
              <span>{money(Math.max(0, quote.total_cents - (quote.deposit_status === 'paid' ? quote.deposit_cents : 0)))}</span>
            </div>
          </>
        )}
        {quote.notes && <p className="sv-muted text-sm pt-2">{quote.notes}</p>}
      </div>

      <div className="sv-action space-y-2">
        {(quote.status === 'draft' || quote.status === 'sent') && (
          <button onClick={send} disabled={busy} className="sv-btn sv-btn-primary w-full">
            {quote.status === 'sent' ? 'Resend link' : 'Send quote'}
          </button>
        )}
        {quote.deposit_status === 'paid' && !confirmRefund && (
          <button onClick={() => setConfirmRefund(true)} disabled={busy} className="sv-btn sv-btn-secondary w-full">
            Refund deposit
          </button>
        )}
        {quote.deposit_status === 'paid' && confirmRefund && (
          <div className="sv-card space-y-3">
            <p className="font-semibold">Refund the deposit?</p>
            <p className="sv-muted text-sm">This sends the deposit back to the customer.</p>
            <p className="sv-muted text-sm">The original processing fee isn't returned.</p>
            <button onClick={refundDeposit} disabled={busy} className="sv-btn sv-btn-primary w-full">{busy ? 'Refunding…' : 'Confirm refund'}</button>
            <button onClick={() => setConfirmRefund(false)} className="sv-btn sv-btn-secondary w-full">Cancel</button>
          </div>
        )}
        {quote.status === 'approved' && quote.job_id && (
          <>
            <Link href={`/dashboard/jobs/schedule?customerId=${quote.customer_id}&jobId=${quote.job_id}&quoteId=${quote.id}`} className="sv-btn sv-btn-primary w-full">
              Schedule this
            </Link>
            <Link href={`/dashboard/jobs/schedule?customerId=${quote.customer_id}&jobId=${quote.job_id}&quoteId=${quote.id}&repeat=weekly`} className="sv-btn sv-btn-secondary w-full">
              Make this repeat
            </Link>
          </>
        )}
        {quote.job_id && (
          <Link href={`/dashboard/jobs/${quote.job_id}`} className="sv-btn sv-btn-secondary w-full">
            View job
          </Link>
        )}
      </div>
      <p className="sv-muted text-sm">Approved quotes cannot be edited. When the job is marked done, only the remaining balance is charged. Payouts take about 2 business days.</p>
    </div>
  )
}
