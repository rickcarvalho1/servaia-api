'use client'

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { toCsv } from '@/lib/csv'

function money(value: number) {
  const amount = Math.abs(value).toFixed(2)
  return value < 0 ? `($${amount})` : `$${amount}`
}

function Line({ label, value, indent = false, bold = false, tip }: { label: string; value: number; indent?: boolean; bold?: boolean; tip?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={`flex justify-between gap-3 py-2 ${indent ? 'pl-4' : ''} ${bold ? 'font-semibold' : ''}`}>
      <span>
        {label}
        {tip && <button type="button" className="ml-2 text-xs underline" onClick={() => setOpen((value) => !value)}>Info</button>}
        {open && tip && <span className="block sv-muted text-sm font-normal mt-1">{tip}</span>}
      </span>
      <span>{money(value)}</span>
    </div>
  )
}

function SummaryDetail() {
  const params = useSearchParams()
  const [data, setData] = useState<any>(null)
  const [qb, setQb] = useState<any>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch(`/api/reports?${params.toString()}`).then((res) => res.json()).then(setData).catch(() => {})
  }, [params])

  if (!data) return <div className="sv-page sv-muted">Loading…</div>
  const sales = data.sales
  const services = (sales.byService || []).reduce((sum: number, row: any) => sum + Number(row.revenue || 0), 0)

  function exportCsv() {
    const blob = new Blob([toCsv([
      ['Gross sales', sales.grossSales],
      ['Refunds', sales.refunds],
      ['Net sales', sales.netSales],
      ['Tips', sales.tips || 0],
      ['Cancellation fees', sales.cancellationFees || 0],
      ['Total collected', sales.totalCollected],
      ['Processing fees', sales.processingFees],
      ['Net total', sales.netTotal],
    ])], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'sales.csv'
    a.click()
  }

  async function exportQuickBooks() {
    const res = await fetch('/api/reports/quickbooks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ start: data.range.start, end: data.range.end }),
    })
    const json = await res.json()
    if (!res.ok) setError(json.error || 'Could not export.')
    else setQb(json)
  }

  function download(file: any) {
    const blob = new Blob([file.csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = file.name
    a.click()
  }

  return (
    <div className="sv-page space-y-4">
      <Link href="/dashboard/reports" className="text-sm sv-muted">Reports</Link>
      <h1 className="sv-title">Sales summary</h1>
      <section className="sv-card">
        <Line label="Gross sales" value={sales.grossSales} bold tip="Sales collected in these dates, including payments that were later refunded." />
        {services > 0 && <Line label="Services" value={services} indent />}
        {sales.refunds > 0 && <Line label="Refunds" value={-sales.refunds} />}
        <Line label="Net sales" value={sales.netSales} bold tip="Gross sales minus refunds." />
        <Line label="Tips" value={sales.tips || 0} tip="Tips are kept separate from sales." />
        <Line label="Cancellation fees" value={sales.cancellationFees || 0} tip="Cancellation fees charged in these dates." />
        <Line label="Total collected" value={sales.totalCollected} bold tip="Net sales plus tips and cancellation fees." />
        {(sales.summaryMethods || []).map((row: any) => <Line key={row.name} label={row.name} value={row.amount} indent />)}
        {sales.processingFees > 0 && <Line label="Processing fees" value={-sales.processingFees} tip="Payment processing for card and bank payments." />}
        <Line label="Net total" value={sales.netTotal} bold />
      </section>
      <button className="sv-btn sv-btn-secondary w-full" onClick={exportCsv}>Export sales CSV</button>
      <button className="sv-btn sv-btn-primary w-full" onClick={exportQuickBooks}>Export for QuickBooks</button>
      {error && <p className="sv-error">{error}</p>}
      {qb && (
        <div className="sv-card space-y-2">
          {qb.files.filter((file: any) => file.kind === 'journals').map((file: any) => (
            <button key={file.name} className="sv-btn sv-btn-primary w-full" onClick={() => download(file)}>Download for QuickBooks</button>
          ))}
        </div>
      )}
    </div>
  )
}

export default function SummaryPage() {
  return <Suspense fallback={<div className="sv-page sv-muted">Loading…</div>}><SummaryDetail /></Suspense>
}
