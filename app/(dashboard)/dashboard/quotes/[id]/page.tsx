'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'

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
      setMessage(data.quoteUrl ? `${data.message} ${data.quoteUrl}` : data.message)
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

  if (!quote && !error) return <div className="p-8 text-sm text-[#6B7490]">Loading quote...</div>
  if (!quote) return <div className="p-8 text-sm text-red-700">{error}</div>

  const locked = quote.status !== 'draft'
  const lines = quote.quote_line_items || []
  const customer = quote.customers || {}

  return (
    <div className="p-4 lg:p-8 max-w-3xl mx-auto space-y-6">
      <Link href="/dashboard/quotes" className="text-sm text-[#6B7490]">← Quotes</Link>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-[#0E1117]" style={{ fontFamily: 'Cormorant Garamond, Georgia, serif' }}>
            {customer.full_name || customer.name || 'Quote'}
          </h1>
          <p className="text-sm text-[#6B7490] capitalize mt-1">{quote.status}{locked ? ' · locked' : ''}</p>
        </div>
        <div className="text-2xl font-bold font-mono">{money(quote.total_cents)}</div>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}
      {message && <div className="p-3 rounded-lg bg-green-50 text-green-800 text-sm break-all">{message}</div>}

      <div className="bg-white rounded-xl border border-[#DDE1EC] p-5 space-y-3">
        {lines.map((line: any) => (
          <div key={line.id} className="flex justify-between text-sm">
            <span>{line.description}{Number(line.quantity) !== 1 ? ` × ${line.quantity}` : ''}</span>
            <span className="font-mono">{money(Math.round(Number(line.quantity) * line.unit_price_cents))}</span>
          </div>
        ))}
        <div className="border-t border-[#DDE1EC] pt-3 flex justify-between text-sm">
          <span>Deposit</span>
          <span className="font-mono">{money(quote.deposit_cents)} · {quote.deposit_status}</span>
        </div>
        <div className="flex justify-between text-sm font-semibold">
          <span>Remaining after deposit</span>
          <span className="font-mono">{money(Math.max(0, quote.total_cents - (quote.deposit_status === 'paid' ? quote.deposit_cents : 0)))}</span>
        </div>
        {quote.notes && <p className="text-sm text-[#6B7490] pt-2">{quote.notes}</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        {(quote.status === 'draft' || quote.status === 'sent') && (
          <button onClick={send} disabled={busy} className="px-4 py-2.5 bg-[#0E1117] text-white rounded-lg text-sm font-semibold disabled:opacity-50">
            {quote.status === 'sent' ? 'Resend link' : 'Send quote'}
          </button>
        )}
        {quote.deposit_status === 'paid' && (
          <button onClick={refundDeposit} disabled={busy} className="px-4 py-2.5 border border-[#DDE1EC] rounded-lg text-sm font-semibold disabled:opacity-50">
            Refund deposit
          </button>
        )}
        {quote.job_id && (
          <Link href={`/dashboard/jobs/${quote.job_id}`} className="px-4 py-2.5 border border-[#DDE1EC] rounded-lg text-sm font-semibold">
            View job
          </Link>
        )}
      </div>
      <p className="text-xs text-[#6B7490]">Approved quotes cannot be edited. When the job is marked done, only the remaining balance is charged. Payouts take about 2 business days.</p>
    </div>
  )
}
