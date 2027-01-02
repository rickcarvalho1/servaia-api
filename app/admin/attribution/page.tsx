import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { isAdminEmail } from '@/lib/admin'
import { loadAdminAttributionCompanies, loadAdminPayments, loadAdminQuoteDeposits } from '@/lib/admin-data'
import { adminFakeDataEnabled, loadFakeAdminAttribution } from '@/lib/admin-preview'
import {
  buildAttributionReportRow,
  summarizeAttribution,
} from '@/lib/attribution-report'
import ServaiaLogo from '@/components/ui/ServaiaLogo'

function formatDate(date?: string | null) {
  if (!date) return 'None yet'
  return new Date(date).toLocaleDateString()
}

export default async function AdminAttributionPage() {
  const fake = adminFakeDataEnabled()

  if (!fake) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user || !isAdminEmail(user.email)) {
      redirect('/login')
    }
  }

  const report = fake
    ? loadFakeAdminAttribution()
    : await (async () => {
        const [{ companies, migrationApplied }, payments, deposits] = await Promise.all([
          loadAdminAttributionCompanies(),
          loadAdminPayments(),
          loadAdminQuoteDeposits(),
        ])
        const rows = companies.map((company) => buildAttributionReportRow(company, payments, deposits))
        return { rows, summary: summarizeAttribution(rows), migrationApplied }
      })()

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <header className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-3"><ServaiaLogo /></div>
          <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">Owner admin</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Signup attribution
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">
            First-touch source, campaign, and ad for each business signup, plus payouts and the first live card charge.
          </p>
          <p className="mt-3 text-sm">
            <Link href="/admin" className="font-medium text-slate-900 underline">Back to owner admin</Link>
          </p>
          {fake ? (
            <p className="mt-3 rounded-2xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Showing clearly fake local data for screen checks. These are not real businesses.
            </p>
          ) : null}
          {!report.migrationApplied ? (
            <p className="mt-3 rounded-2xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Attribution columns are not in the database yet. Apply supabase/migrations/20270117_signup_attribution.sql, then reload this page.
            </p>
          ) : null}
        </header>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold text-slate-900">By source, campaign, and ad</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-3 py-3 font-medium text-slate-600">Source</th>
                  <th className="px-3 py-3 font-medium text-slate-600">Campaign</th>
                  <th className="px-3 py-3 font-medium text-slate-600">Ad</th>
                  <th className="px-3 py-3 font-medium text-slate-600">Signups</th>
                  <th className="px-3 py-3 font-medium text-slate-600">Payouts connected</th>
                  <th className="px-3 py-3 font-medium text-slate-600">First live card charge</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {report.summary.map((row) => (
                  <tr key={`${row.source}-${row.campaign}-${row.ad}`}>
                    <td className="px-3 py-3 text-slate-900">{row.source}</td>
                    <td className="px-3 py-3 text-slate-900">{row.campaign}</td>
                    <td className="px-3 py-3 text-slate-900">{row.ad}</td>
                    <td className="px-3 py-3 text-slate-900">{row.signups}</td>
                    <td className="px-3 py-3 text-slate-900">{row.payoutsConnected}</td>
                    <td className="px-3 py-3 text-slate-900">{row.firstLiveCardCharges}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold text-slate-900">Business signups</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-3 py-3 font-medium text-slate-600">Business</th>
                  <th className="px-3 py-3 font-medium text-slate-600">Source</th>
                  <th className="px-3 py-3 font-medium text-slate-600">Campaign</th>
                  <th className="px-3 py-3 font-medium text-slate-600">Ad</th>
                  <th className="px-3 py-3 font-medium text-slate-600">Payouts</th>
                  <th className="px-3 py-3 font-medium text-slate-600">First live card charge</th>
                  <th className="px-3 py-3 font-medium text-slate-600">Signed up</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {report.rows.map((row) => (
                  <tr key={row.id}>
                    <td className="px-3 py-3">
                      <Link href={`/admin/company/${row.id}`} className="font-medium text-slate-900 hover:underline">
                        {row.name}
                      </Link>
                      <div className="text-slate-500">{row.ownerEmail || 'No email'}</div>
                    </td>
                    <td className="px-3 py-3 text-slate-900">{row.source}</td>
                    <td className="px-3 py-3 text-slate-900">{row.campaign}</td>
                    <td className="px-3 py-3 text-slate-900">{row.ad}</td>
                    <td className="px-3 py-3 text-slate-900">{row.payoutsConnected ? 'Connected' : 'Not connected'}</td>
                    <td className="px-3 py-3 text-slate-900">{formatDate(row.firstLiveCardChargeAt)}</td>
                    <td className="px-3 py-3 text-slate-900">{formatDate(row.signupAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  )
}
