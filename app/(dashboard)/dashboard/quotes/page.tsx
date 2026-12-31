'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'

function money(cents: number) {
  return `$${(Number(cents || 0) / 100).toFixed(2)}`
}

export default function QuotesPage() {
  const [quotes, setQuotes] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/quotes').then((res) => res.json().then((data) => {
      if (!res.ok) setError(data.error || 'Could not load quotes')
      else setQuotes(data.quotes || [])
      setLoading(false)
    }))
  }, [])

  if (loading) return <div className="sv-page sv-muted">Loading…</div>

  return (
    <div className="sv-page space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="sv-title">Quotes</h1>
        <Link href="/dashboard/quotes/new" className="sv-btn sv-btn-primary">New quote</Link>
      </div>
      {error && <p className="sv-error">{error}</p>}
      {quotes.length === 0 ? <p className="sv-empty">No quotes yet.</p> : (
        <div className="sv-card">
          {quotes.map((quote) => (
            <Link key={quote.id} href={`/dashboard/quotes/${quote.id}`} className="flex justify-between py-3 border-b border-[var(--line)] last:border-0">
              <span>
                <span className="block font-semibold">{quote.customers?.full_name || quote.customers?.name || 'Customer'}</span>
                <span className="sv-muted text-sm">{quote.status}</span>
              </span>
              <span className="font-semibold">{money(quote.total_cents)}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
