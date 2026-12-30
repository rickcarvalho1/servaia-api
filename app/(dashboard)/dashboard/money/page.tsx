import Link from 'next/link'

export default function MoneyPage() {
  return (
    <div className="sv-page space-y-4">
      <h1 className="sv-title">Money</h1>
      <Link href="/dashboard/settings/stripe-connect" className="sv-card block font-semibold">Payouts</Link>
      <Link href="/dashboard/invoices/new" className="sv-card block font-semibold">Invoice</Link>
      <Link href="/dashboard/recurring" className="sv-card block font-semibold">Repeat billing</Link>
      <Link href="/dashboard/billing" className="sv-card block font-semibold">Plan</Link>
      <Link href="/dashboard/reports" className="sv-card block font-semibold">Reports</Link>
      <Link href="/dashboard/team" className="sv-card block font-semibold">Team</Link>
      <Link href="/dashboard/settings" className="sv-card block font-semibold">Settings</Link>
    </div>
  )
}
