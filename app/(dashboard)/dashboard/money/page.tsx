'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'

export default function MoneyPage() {
  const [owed, setOwed] = useState(0)
  const [paid, setPaid] = useState(0)
  const [owing, setOwing] = useState<Array<{ id: string; name: string; amount: number; jobId: string }>>([])

  useEffect(() => {
    fetch('/api/reports?period=month').then((res) => res.json()).then((data) => {
      const rows = data.unpaid?.cashToCollect || []
      const unpaid = rows.reduce((sum: number, job: any) => sum + Number(job.amount || 0) - Number(job.amount_received || 0), 0)
      setOwed(unpaid)
      setPaid(Number(data.sales?.netSales || 0))
      setOwing(rows.map((job: any) => ({
        id: job.customer_id || job.id,
        jobId: job.id,
        name: job.customers?.full_name || job.customers?.name || 'Customer',
        amount: Number(job.amount || 0) - Number(job.amount_received || 0),
      })))
    }).catch(() => {})
  }, [])

  return (
    <div className="sv-page space-y-4">
      <h1 className="sv-title">Money</h1>
      <div className="sv-card space-y-3">
        <p className="sv-muted text-sm">Owed</p>
        <p className="text-3xl font-bold">${owed.toFixed(2)}</p>
        {owing.length === 0 ? <p className="sv-muted text-sm">Nobody owes right now.</p> : owing.map((row) => (
          <Link key={row.jobId} href={`/dashboard/jobs/${row.jobId}`} className="flex justify-between border-t border-[var(--line)] pt-3">
            <span>{row.name}</span>
            <span className="font-semibold">${row.amount.toFixed(2)}</span>
          </Link>
        ))}
      </div>
      <div className="sv-card">
        <p className="sv-muted text-sm">Net sales this month</p>
        <p className="text-3xl font-bold">${paid.toFixed(2)}</p>
      </div>
      <Link href="/dashboard/settings/stripe-connect" className="sv-card block font-semibold">Payouts</Link>
      <Link href="/dashboard/invoices/new" className="sv-card block font-semibold">Invoice</Link>
      <Link href="/dashboard/recurring" className="sv-card block font-semibold">Repeat billing</Link>
    </div>
  )
}
