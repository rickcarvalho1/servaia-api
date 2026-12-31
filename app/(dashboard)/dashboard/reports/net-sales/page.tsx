'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import SalesChart from '@/components/ui/SalesChart'
import { compareLabel } from '@/lib/reports'

function NetSalesDetail() {
  const params = useSearchParams()
  const [data, setData] = useState<any>(null)

  useEffect(() => {
    fetch(`/api/reports?${params.toString()}`).then((res) => res.json()).then(setData).catch(() => {})
  }, [params])

  const rows = useMemo(() => {
    if (!data) return []
    const period = params.get('period') || 'month'
    const current = period === 'today' ? data.sales.byHour : period === 'year' ? data.sales.byMonth : data.sales.byDay
    const prior = data.sales.previousByDay || []
    return (current || []).map((row: any, index: number) => ({
      key: row.hour || row.date || row.month,
      amount: Number(row.amount || 0),
      prior: Number(prior[index]?.amount || 0),
    }))
  }, [data, params])

  if (!data) return <div className="sv-page sv-muted">Loading…</div>
  const period = params.get('period') || 'month'

  return (
    <div className="sv-page space-y-4">
      <Link href={`/dashboard/reports`} className="text-sm sv-muted">Reports</Link>
      <h1 className="sv-title">Net sales</h1>
      <p className="text-4xl font-bold">${Number(data.sales.netSales).toFixed(2)}</p>
      <p className="sv-muted text-sm">{compareLabel(period, data.range?.start)} · ${Number(data.sales.previousNetSales || 0).toFixed(2)}</p>
      <div className="sv-card">
        <SalesChart rows={rows} compare />
      </div>
    </div>
  )
}

export default function NetSalesPage() {
  return <Suspense fallback={<div className="sv-page sv-muted">Loading…</div>}><NetSalesDetail /></Suspense>
}
