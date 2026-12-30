'use client'

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'

function Bars({ rows }: { rows: Array<{ name: string; revenue: number; tips?: number }> }) {
  const max = Math.max(1, ...rows.map((row) => row.revenue))
  return (
    <div className="space-y-3">
      {rows.map((row) => (
        <div key={row.name}>
          <div className="flex justify-between text-sm"><span>{row.name}</span><span>${row.revenue.toFixed(2)}{row.tips ? ` · Tips $${row.tips.toFixed(2)}` : ''}</span></div>
          <div className="h-3 bg-[var(--line)] rounded-full mt-1">
            <div className="h-3 bg-[var(--accent)] rounded-full" style={{ width: `${Math.max(6, (row.revenue / max) * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  )
}

function BreakdownDetail() {
  const params = useSearchParams()
  const [data, setData] = useState<any>(null)
  const kind = params.get('kind') || 'services'

  useEffect(() => {
    const query = new URLSearchParams(params.toString())
    query.delete('kind')
    fetch(`/api/reports?${query}`).then((res) => res.json()).then(setData).catch(() => {})
  }, [params])

  if (!data) return <div className="sv-page sv-muted">Loading…</div>
  const rows = kind === 'customers'
    ? (data.customers.top || []).map((row: any) => ({ name: row.name, revenue: Number(row.revenue || 0) }))
    : kind === 'team'
      ? (data.jobs.byCrew || []).map((row: any) => ({ name: row.name, revenue: Number(row.revenue || 0), tips: Number(row.tips || 0) }))
      : (data.sales.byService || []).map((row: any) => ({ name: row.name, revenue: Number(row.revenue || 0) }))
  const ranked = [...rows].sort((a, b) => b.revenue - a.revenue)
  const top = ranked.slice(0, 5)
  const bottom = [...ranked].reverse().slice(0, 5)

  return (
    <div className="sv-page space-y-4">
      <Link href="/dashboard/reports" className="text-sm sv-muted">Reports</Link>
      <h1 className="sv-title">{kind === 'customers' ? 'Customers' : kind === 'team' ? 'Team' : 'Services'}</h1>
      <section className="sv-card space-y-3">
        <h2 className="font-semibold">Top 5</h2>
        <Bars rows={top} />
      </section>
      <section className="sv-card space-y-3">
        <h2 className="font-semibold">Bottom 5</h2>
        <Bars rows={bottom} />
      </section>
    </div>
  )
}

export default function BreakdownPage() {
  return <Suspense fallback={<div className="sv-page sv-muted">Loading…</div>}><BreakdownDetail /></Suspense>
}
