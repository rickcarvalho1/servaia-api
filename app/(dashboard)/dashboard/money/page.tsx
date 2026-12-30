'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'

export default function MoneyPage() {
  const [owed, setOwed] = useState(0)
  const [paid, setPaid] = useState(0)

  useEffect(() => {
    fetch('/api/reports?period=month').then((res) => res.json()).then((data) => {
      const unpaid = (data.unpaid?.cashToCollect || []).reduce((sum: number, job: any) => sum + Number(job.amount || 0) - Number(job.amount_received || 0), 0)
      setOwed(unpaid)
      setPaid(Number(data.sales?.afterFees || 0))
    }).catch(() => {})
  }, [])

  return (
    <div className="sv-page space-y-4">
      <h1 className="sv-title">Money</h1>
      <div className="sv-card">
        <p className="sv-muted text-sm">Owed</p>
        <p className="text-3xl font-bold">${owed.toFixed(2)}</p>
      </div>
      <div className="sv-card">
        <p className="sv-muted text-sm">Net this month</p>
        <p className="text-3xl font-bold">${paid.toFixed(2)}</p>
      </div>
      <Link href="/dashboard/settings/stripe-connect" className="sv-card block font-semibold">Payouts</Link>
      <Link href="/dashboard/invoices/new" className="sv-card block font-semibold">Invoice</Link>
      <Link href="/dashboard/recurring" className="sv-card block font-semibold">Repeat billing</Link>
      <Link href="/dashboard/billing" className="sv-card block font-semibold">Plan</Link>
      <Link href="/dashboard/team" className="sv-card block font-semibold">Team</Link>
      <Link href="/dashboard/settings" className="sv-card block font-semibold">Settings</Link>
    </div>
  )
}
