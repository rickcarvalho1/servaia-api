'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { FileText, Plus } from 'lucide-react'

function money(cents: number) {
  return `$${(Number(cents || 0) / 100).toFixed(2)}`
}

export default function QuotesPage() {
  const [quotes, setQuotes] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    async function load() {
      const res = await fetch('/api/quotes')
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Could not load quotes')
        setLoading(false)
        return
      }
      setQuotes(data.quotes || [])
      setLoading(false)
    }
    load()
  }, [])

  if (loading) return <div className="p-8 text-sm text-[#6B7490]">Loading quotes...</div>

  return (
    <div className="p-4 lg:p-8 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold text-[#0E1117]" style={{ fontFamily: 'Cormorant Garamond, Georgia, serif' }}>
            Quotes
          </h1>
          <p className="text-sm text-[#6B7490] mt-1">Send a quote, collect approval, then charge the remaining balance when the job is done.</p>
        </div>
        <Link href="/dashboard/quotes/new" className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0E1117] text-white text-sm font-semibold rounded-lg">
          <Plus size={16} /> New quote
        </Link>
      </div>

      {error && <div className="mb-4 p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}

      <div className="bg-white rounded-xl border border-[#DDE1EC] shadow-sm">
        {quotes.length === 0 ? (
          <div className="py-16 text-center">
            <FileText size={36} className="mx-auto mb-3 text-[#DDE1EC]" />
            <p className="font-semibold text-[#0E1117]">No quotes yet</p>
            <p className="text-sm text-[#6B7490] mt-1 mb-4">Quotes are available on Free and Pro.</p>
            <Link href="/dashboard/quotes/new" className="text-sm font-semibold text-[#4F8EF7]">Create a quote →</Link>
          </div>
        ) : (
          quotes.map((quote) => (
            <Link key={quote.id} href={`/dashboard/quotes/${quote.id}`} className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[#DDE1EC] last:border-0 hover:bg-gray-50">
              <div>
                <div className="text-sm font-semibold text-[#0E1117]">{quote.customers?.full_name || quote.customers?.name || 'Customer'}</div>
                <div className="text-xs text-[#6B7490] capitalize">{quote.status}{quote.deposit_cents > 0 ? ` · deposit ${money(quote.deposit_cents)}` : ''}</div>
              </div>
              <div className="text-sm font-mono font-semibold text-[#0E1117]">{money(quote.total_cents)}</div>
            </Link>
          ))
        )}
      </div>
    </div>
  )
}
