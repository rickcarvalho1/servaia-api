'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import SalesChart from '@/components/ui/SalesChart'
import { compareLabel, percentChange } from '@/lib/reports'
import { formatRangeLabel, reportQuery, shiftAnchor } from '@/lib/report-query'

const PERIODS = [
  ['today', 'Day'],
  ['week', 'Week'],
  ['month', 'Month'],
  ['year', 'Year'],
]

function ChangePill({ current, previous }: { current: number; previous: number }) {
  const change = percentChange(current, previous)
  if (change == null) return <span className="text-xs font-semibold text-[var(--accent)] bg-[#e8f5ee] rounded-full px-2 py-1">New</span>
  const up = change >= 0
  return (
    <span className={`text-xs font-semibold rounded-full px-2 py-1 ${up ? 'text-[var(--accent)] bg-[#e8f5ee]' : 'text-[var(--danger)] bg-[#fdecea]'}`}>
      {up ? '▲' : '▼'} {Math.abs(change).toFixed(0)}%
    </span>
  )
}

function topBottom(rows: Array<{ name: string; revenue: number }>) {
  const ranked = [...rows].sort((a, b) => b.revenue - a.revenue)
  return { top: ranked[0]?.name || '—', bottom: ranked[ranked.length - 1]?.name || '—' }
}

export default function ReportsPage() {
  const [period, setPeriod] = useState('month')
  const [anchor, setAnchor] = useState('')
  const [compare, setCompare] = useState(false)
  const [data, setData] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)
  const [latest, setLatest] = useState('')

  async function load(nextPeriod = period, nextAnchor = anchor) {
    const res = await fetch(`/api/reports?${reportQuery(nextPeriod, nextAnchor)}`)
    const json = await res.json()
    if (!res.ok) setError(json.error || 'Could not load reports.')
    else {
      setData(json)
      if (!nextAnchor && json.range?.end) setAnchor(json.range.end)
      if (!latest && json.range?.end && nextPeriod !== 'custom') setLatest(json.range.end)
    }
  }

  useEffect(() => { load() }, [period, anchor])

  const chartRows = useMemo(() => {
    if (!data) return []
    if (period === 'today') {
      return (data.sales.byHour || []).map((row: any) => ({ key: row.hour, amount: Number(row.amount || 0) }))
    }
    const prior = data.sales.previousByDay || []
    if (period === 'year') {
      return (data.sales.byMonth || []).map((row: any, index: number) => ({ key: row.month, amount: Number(row.amount || 0), prior: Number(prior[index]?.amount || 0) }))
    }
    return (data.sales.byDay || []).map((row: any, index: number) => ({ key: row.date, amount: Number(row.amount || 0), prior: Number(prior[index]?.amount || 0) }))
  }, [data, period])

  if (!data) return <div className="sv-page sv-muted">{error || 'Loading reports…'}</div>

  const query = reportQuery(period, anchor || data.range?.end || '')
  const services = topBottom((data.sales.byService || []).map((row: any) => ({ name: row.name, revenue: row.revenue })))
  const customers = topBottom((data.customers.top || []).map((row: any) => ({ name: row.name, revenue: row.revenue })))
  const team = topBottom((data.jobs.byCrew || []).map((row: any) => ({ name: row.name, revenue: row.revenue })))
  const metrics = [
    ['Net sales', data.sales.netSales, data.sales.previousNetSales, `/dashboard/reports/net-sales?${query}`],
    ['Gross sales', data.sales.grossSales, data.sales.previousCollected, ''],
    ['Jobs paid', data.sales.jobsPaid, data.sales.previousJobs, ''],
    ['Average sale', data.sales.averageSale, data.sales.previousAverage, ''],
    ['Tips', data.sales.tips || 0, 0, ''],
  ] as const

  return (
    <div className="sv-page space-y-4">
      <h1 className="sv-title">Reports</h1>
      <div className="flex items-center justify-between gap-2">
        <button className="sv-btn sv-btn-secondary" onClick={() => setAnchor(shiftAnchor(period, anchor || data.range.end, -1))} aria-label="Previous range">‹</button>
        <p className="font-semibold text-center">{formatRangeLabel(data.range?.start, data.range?.end)}</p>
        <button className="sv-btn sv-btn-secondary" disabled={Boolean(latest && (data.range?.end || '') >= latest)} onClick={() => setAnchor(shiftAnchor(period, anchor || data.range.end, 1))} aria-label="Next range">›</button>
      </div>
      <div className="flex flex-wrap gap-2">
        {PERIODS.map(([value, label]) => (
          <button key={value} className={`sv-btn ${period === value ? 'sv-btn-primary' : 'sv-btn-secondary'}`} onClick={() => setPeriod(value)}>{label}</button>
        ))}
      </div>

      <section className="sv-card space-y-3">
        <div className="flex items-center justify-between">
          <p className="sv-muted text-sm">Net sales</p>
          <button className="text-sm underline" onClick={() => setCompare((value) => !value)}>{compare ? 'Hide compare' : compareLabel(period, data.range?.start)}</button>
        </div>
        <p className="text-4xl font-bold">${Number(data.sales.netSales).toFixed(2)}</p>
        <SalesChart rows={chartRows} compare={compare} />
      </section>

      <section className="sv-card divide-y divide-[var(--line)]">
        {metrics.map(([label, value, previous, href]) => {
          const body = (
            <div className="flex items-center justify-between gap-3 py-3">
              <span>{label}</span>
              <span className="flex items-center gap-2">
                <span className="font-semibold">{label === 'Jobs paid' ? value : `$${Number(value).toFixed(2)}`}</span>
                <ChangePill current={Number(value)} previous={Number(previous || 0)} />
              </span>
            </div>
          )
          return href ? <Link key={label} href={href}>{body}</Link> : <div key={label}>{body}</div>
        })}
      </section>

      <section className="sv-card space-y-2">
        <div className="grid grid-cols-3 text-sm sv-muted">
          <span>Breakdown</span><span>Top</span><span>Bottom</span>
        </div>
        {[
          ['Services', services, 'services'],
          ['Customers', customers, 'customers'],
          ['Team', team, 'team'],
        ].map(([label, pair, kind]) => (
          <Link key={String(kind)} href={`/dashboard/reports/breakdown?kind=${kind}&${query}`} className="grid grid-cols-3 py-3 border-t border-[var(--line)]">
            <span className="font-semibold">{label as string}</span>
            <span>{(pair as any).top}</span>
            <span>{(pair as any).bottom}</span>
          </Link>
        ))}
      </section>

      <Link href={`/dashboard/reports/summary?${query}`} className="sv-btn sv-btn-primary w-full">Sales summary</Link>
    </div>
  )
}
