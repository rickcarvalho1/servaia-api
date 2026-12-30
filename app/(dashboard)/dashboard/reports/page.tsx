'use client'

import { useEffect, useState } from 'react'
import PartnerHelp from '@/components/ui/PartnerHelp'
import MarkPaidForm from '@/components/ui/MarkPaidForm'
import { toCsv } from '@/lib/csv'
import { chartGrain, chartLabel, previousPeriodCopy, sparseChartLabels } from '@/lib/reports'
import Link from 'next/link'
import NeedsReviewCard from '@/components/ui/NeedsReviewCard'

function ReportChart({ rows }: { rows: Array<{ date?: string; month?: string; amount: number }> }) {
  const [selected, setSelected] = useState<string | null>(null)
  const max = Math.max(1, ...rows.map((row) => row.amount))
  const keys = rows.map((row) => row.date || row.month || '')
  const shown = new Set(sparseChartLabels(keys))
  const active = rows.find((row) => (row.date || row.month) === selected)
  const label = rows.map((row) => `${chartLabel(row.date || row.month || '')}: $${row.amount.toFixed(2)}`).join(', ')
  return (
    <div>
      <div className="flex items-end gap-px h-28" role="img" aria-label={label || 'No sales in this period'}>
        {rows.map((row) => {
          const key = row.date || row.month || ''
          const height = row.amount > 0 ? `${Math.max(8, (row.amount / max) * 100)}%` : '2px'
          return (
            <button
              key={key}
              type="button"
              className="flex-1 min-w-0 h-full flex items-end"
              onClick={() => setSelected(key)}
              aria-label={`${chartLabel(key)} $${row.amount.toFixed(2)}`}
            >
              <span
                className={`block w-full rounded-t ${row.amount > 0 ? 'bg-[var(--accent)]' : 'bg-[var(--line)]'}`}
                style={{ height }}
              />
            </button>
          )
        })}
      </div>
      <div className="flex gap-px mt-2">
        {rows.map((row) => {
          const key = row.date || row.month || ''
          return (
            <span key={key} className="flex-1 min-w-0 text-[10px] leading-tight text-center sv-muted whitespace-nowrap">
              {shown.has(key) ? chartLabel(key) : ''}
            </span>
          )
        })}
      </div>
      {active && (
        <p className="text-sm mt-2">{chartLabel(active.date || active.month || '')}: ${active.amount.toFixed(2)}</p>
      )}
    </div>
  )
}

const PERIODS = [
  ['today', 'Today'],
  ['week', 'This week'],
  ['month', 'This month'],
  ['year', 'This year'],
  ['last_year', 'Last year'],
  ['custom', 'Custom'],
]

export default function ReportsPage() {
  const [period, setPeriod] = useState('month')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [data, setData] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)
  const [qb, setQb] = useState<any>(null)
  const [qbStart, setQbStart] = useState('')
  const [qbEnd, setQbEnd] = useState('')

  async function load() {
    const params = new URLSearchParams({ period })
    if (period === 'custom' && start && end) {
      params.set('start', start)
      params.set('end', end)
    }
    const res = await fetch(`/api/reports?${params}`)
    const json = await res.json()
    if (!res.ok) setError(json.error || 'Could not load reports.')
    else setData(json)
  }

  useEffect(() => { load() }, [period, start, end])

  function exportCsv(name: string, rows: any[][]) {
    const blob = new Blob([toCsv(rows)], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
  }

  function download(file: any) {
    const blob = new Blob([file.csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = file.name
    a.click()
  }

  async function exportQuickBooks() {
    const res = await fetch('/api/reports/quickbooks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ start: qbStart, end: qbEnd }),
    })
    const json = await res.json()
    if (!res.ok) {
      setError(json.error || 'Could not export.')
      return
    }
    setQb(json)
  }

  if (!data) return <div className="sv-page sv-muted">{error || 'Loading reports…'}</div>

  return (
    <div className="sv-page space-y-6">
      <h1 className="sv-title">Reports</h1>
      <div className="flex flex-wrap gap-2">
        {PERIODS.map(([value, label]) => (
          <button key={value} className={`sv-btn ${period === value ? 'sv-btn-primary' : 'sv-btn-secondary'}`} onClick={() => setPeriod(value)}>{label}</button>
        ))}
      </div>
      {period === 'custom' && (
        <div className="grid grid-cols-2 gap-3">
          <input className="sv-input" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          <input className="sv-input" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
      )}

      <section className="sv-card space-y-3">
        <p className="sv-muted text-sm">Net</p>
        <p className="text-4xl font-bold">${data.sales.afterFees.toFixed(2)}</p>
        <p className="sv-muted text-sm">
          {previousPeriodCopy(period, data.sales.previousAfterFees)}
        </p>
        <ReportChart rows={(() => {
          const grain = chartGrain(period, (data.sales.byDay || []).length)
          if (grain === 'month') return data.sales.byMonth
          if (grain === 'week') return data.sales.byWeek
          return data.sales.byDay
        })()} />
        <div className="space-y-2">
          <div className="flex justify-between"><span>Collected</span><span>${data.sales.collected.toFixed(2)}</span></div>
          <div className="flex justify-between"><span>Refunds</span><span>${data.sales.refunds.toFixed(2)}</span></div>
          <div className="flex justify-between"><span>Servaia fees kept</span><span>${data.sales.servaiaFees.toFixed(2)}</span></div>
          <div className="flex justify-between font-semibold"><span>Net</span><span>${data.sales.afterFees.toFixed(2)}</span></div>
        </div>
        <p className="sv-muted text-sm">{data.definitions.collected}</p>
        <p className="sv-muted text-sm">{data.definitions.servaiaFees}</p>
        <button className="sv-btn sv-btn-secondary" onClick={() => exportCsv('sales.csv', [['Collected', data.sales.collected], ['Refunds', data.sales.refunds], ['Fees kept', data.sales.servaiaFees], ['Net', data.sales.afterFees]])}>Export sales CSV</button>
      </section>

      <section className="sv-card space-y-2">
        <h2 className="font-semibold">Customers</h2>
        {data.customers.top.slice(0, 8).map((row: any) => (
          <Link key={row.id} href={`/dashboard/customers/${row.id}`} className="flex justify-between">
            <span>{row.name}</span>
            <span>${row.revenue.toFixed(2)}</span>
          </Link>
        ))}
        <p>New customers: {data.customers.newCustomers.length}</p>
        <p>Not seen in 60 days: {data.customers.notSeen.length}</p>
        <p>Cards on file: {data.customers.cardsOnFile.length}</p>
      </section>

      <section className="sv-card space-y-2">
        <h2 className="font-semibold">Jobs and team</h2>
        <p>Completed jobs: {data.jobs.completedJobs}</p>
        <p>Average job: ${data.jobs.averageJob.toFixed(2)}</p>
        {data.jobs.byCrew.map((row: any) => <p key={row.name}>{row.name}: {row.jobs} jobs, ${row.revenue.toFixed(2)}</p>)}
      </section>

      <section className="sv-card space-y-3">
        <h2 className="font-semibold">Unpaid</h2>
        <p>Failed payments: {data.unpaid.failedPayments.length}</p>
        <p>Unpaid invoices: {data.unpaid.unpaidInvoices.length}</p>
        {data.unpaid.cashToCollect.map((job: any) => (
          <div key={job.id} className="border-t border-[var(--line)] pt-3 space-y-3">
            <Link href={`/dashboard/jobs/${job.id}`} className="flex justify-between">
              <span>{job.customers?.full_name || 'Customer'}</span>
              <span>{job.payment_status === 'needs_review' ? 'Needs review' : 'Unpaid'} · ${Number(job.amount || 0).toFixed(2)}</span>
            </Link>
            {job.payment_status === 'needs_review' ? (
              <NeedsReviewCard jobId={job.id} onDone={load} />
            ) : (
              <MarkPaidForm jobId={job.id} remaining={Number(job.amount || 0) - Number(job.amount_received || 0)} onDone={load} />
            )}
          </div>
        ))}
      </section>

      <section className="sv-card space-y-3">
        <h2 className="font-semibold">Export for QuickBooks</h2>
        <p className="sv-muted text-sm">Download files to import yourself. This is not a QuickBooks connection.</p>
        <div className="grid grid-cols-2 gap-3">
          <input className="sv-input" type="date" value={qbStart} onChange={(e) => setQbStart(e.target.value)} />
          <input className="sv-input" type="date" value={qbEnd} onChange={(e) => setQbEnd(e.target.value)} />
        </div>
        <button className="sv-btn sv-btn-primary" onClick={exportQuickBooks}>Export for QuickBooks</button>
        {qb && (
          <div className="space-y-2">
            {qb.overlapMessage && <p className="sv-error">{qb.overlapMessage}</p>}
            {qb.notes.map((note: string) => <p key={note} className="text-sm">{note}</p>)}
            {qb.files.filter((file: any) => file.kind === 'journals').map((file: any) => (
              <button key={file.name} className="sv-btn sv-btn-primary w-full" onClick={() => download(file)}>Download for QuickBooks</button>
            ))}
            <details>
              <summary className="font-semibold">More files</summary>
              {qb.files.filter((file: any) => file.kind !== 'journals').map((file: any) => (
                <button key={file.name} className="sv-btn sv-btn-secondary w-full mt-2" onClick={() => download(file)}>
                  {file.kind === 'invoices' ? 'Invoices' : file.kind === 'customers' ? 'Customers' : file.kind === 'products' ? 'Products and services' : 'Accountant summary'}
                </button>
              ))}
            </details>
            <ol className="text-sm list-decimal pl-5 space-y-1">
              <li>In QuickBooks, add the accounts Sales, Servaia Fees, and Servaia Clearing if they are missing.</li>
              <li>Turn off account numbers.</li>
              <li>Go to Settings, then Import data, then Journal Entries.</li>
              <li>Upload the journal file and match the columns.</li>
              <li>When the bank deposit arrives, match it to Servaia Clearing. Do not count it as new income.</li>
            </ol>
          </div>
        )}
      </section>

      <PartnerHelp />
    </div>
  )
}
