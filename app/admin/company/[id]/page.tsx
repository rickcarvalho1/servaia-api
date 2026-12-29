import { createClient } from '@/lib/supabase/server'
import { isAdminEmail } from '@/lib/admin'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { loadAdminBusinessDetail } from '@/lib/admin-data'
import { adminFakeDataEnabled, loadFakeAdminBusinessDetail } from '@/lib/admin-preview'
import {
  billingStatusLabel,
  businessDisplayName,
  customerCountLabel,
  paymentMethodLabel,
  paymentStatusLabel,
} from '@/lib/admin-metrics'
import DeleteBusinessForm from './DeleteBusinessForm'

function formatDate(date?: string | null) {
  if (!date) return 'None yet'
  return new Date(date).toLocaleString()
}

function money(amount: number) {
  return `$${Number(amount || 0).toFixed(2)}`
}

export default async function CompanyDashboardPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const fake = adminFakeDataEnabled()

  if (!fake) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user || !isAdminEmail(user.email)) {
      redirect('/login')
    }
  }

  const detail = fake ? loadFakeAdminBusinessDetail(id) : await loadAdminBusinessDetail(id)
  if (!detail) {
    redirect('/admin')
  }

  const company = detail.company
  const name = businessDisplayName(company)
  const plan = company.planLabel

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        <div>
          <Link href="/admin" className="text-sm font-medium text-slate-600 hover:text-slate-900">
            Back to owner admin
          </Link>
          <h1 className="mt-3 text-2xl font-bold text-slate-900 sm:text-3xl">{name}</h1>
          <p className="mt-2 text-sm text-slate-600">
            {plan === 'pro' ? 'Pro' : 'Free'} · {customerCountLabel(plan, detail.customerCount)} customers
          </p>
          {fake ? (
            <p className="mt-3 rounded-2xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Showing clearly fake local data for screen checks. This is not a real business.
            </p>
          ) : null}
        </div>

        <section className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">Owner contact</h2>
            <p className="mt-3 text-sm text-slate-700">{company.owner_name || 'No owner name'}</p>
            <p className="text-sm text-slate-700">{company.owner_email || 'No email'}</p>
            <p className="text-sm text-slate-700">{company.owner_phone || 'No phone'}</p>
            <p className="mt-3 text-sm text-slate-500">Signed up {formatDate(company.created_at)}</p>
          </div>
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">Pro status</h2>
            <p className="mt-3 text-sm text-slate-700">Current plan: {plan === 'pro' ? 'Pro' : 'Free'}</p>
            <p className="text-sm text-slate-700">Pro billing: {billingStatusLabel(company)}</p>
            <p className="text-sm text-slate-700">
              Paid period ends:{' '}
              {company.pro_current_period_end
                ? formatDate(company.pro_current_period_end)
                : plan === 'pro'
                  ? 'Stripe has not sent a period end yet'
                  : 'No paid Pro period'}
            </p>
            <p className="mt-3 text-sm text-slate-500">
              Pro access follows Stripe Billing. This page cannot mark a business as paid.
            </p>
          </div>
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Setup steps</h2>
          <ul className="mt-4 space-y-2">
            {detail.setupSteps.map((step) => (
              <li key={step.id} className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3 text-sm">
                <span className="text-slate-800">{step.label}</span>
                <span className={step.done ? 'font-medium text-emerald-700' : 'font-medium text-amber-700'}>
                  {step.done ? 'Done' : 'Not done'}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Quotes by status</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {detail.quotesByStatus.map((quote) => (
              <div key={quote.status} className="rounded-2xl bg-slate-50 p-3">
                <p className="text-xs uppercase tracking-wide text-slate-500">{quote.status}</p>
                <p className="mt-1 text-xl font-semibold text-slate-900">{quote.count}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Jobs</h2>
          <div className="mt-4 space-y-3">
            {detail.jobs.length === 0 ? (
              <p className="text-sm text-slate-600">No jobs yet.</p>
            ) : (
              detail.jobs.map((job) => (
                <div key={job.id} className="rounded-2xl border border-slate-200 px-4 py-3">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <p className="font-medium text-slate-900">{job.customerName}</p>
                    <p className="text-sm text-slate-700">{money(job.amount)}</p>
                  </div>
                  <p className="mt-1 text-sm text-slate-500">
                    Job {job.jobStatus || 'unknown'} · {paymentStatusLabel(job.paymentStatus)} · {formatDate(job.when)}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">Payments</h2>
            <div className="mt-4 space-y-3">
              {detail.payments.length === 0 ? (
                <p className="text-sm text-slate-600">No payments yet.</p>
              ) : (
                detail.payments.map((payment) => (
                  <div key={payment.id} className="rounded-2xl bg-slate-50 px-4 py-3 text-sm">
                    <p className="font-medium text-slate-900">{payment.customerName} · {money(payment.amount)}</p>
                    <p className="mt-1 text-slate-500">
                      {paymentStatusLabel(payment.status)} · {paymentMethodLabel(payment.method)} · {formatDate(payment.when)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">Refunds</h2>
            <div className="mt-4 space-y-3">
              {detail.refunds.length === 0 ? (
                <p className="text-sm text-slate-600">No refunds.</p>
              ) : (
                detail.refunds.map((refund) => (
                  <div key={refund.id} className="rounded-2xl bg-slate-50 px-4 py-3 text-sm">
                    <p className="font-medium text-slate-900">{refund.label}</p>
                    <p className="mt-1 text-slate-500">
                      ${(refund.amountCents / 100).toFixed(2)} · {formatDate(refund.when)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Team</h2>
          <div className="mt-4 space-y-3">
            {detail.team.length === 0 ? (
              <p className="text-sm text-slate-600">No team members are linked.</p>
            ) : (
              detail.team.map((member) => (
                <div key={member.id} className="rounded-2xl bg-slate-50 px-4 py-3 text-sm">
                  <p className="font-medium text-slate-900">{member.name}</p>
                  <p className="mt-1 text-slate-500">
                    {member.role} · {member.email || 'No email'} · {member.active ? 'Active' : 'Inactive'}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>

        <DeleteBusinessForm
          companyId={company.id}
          companyName={name}
          blockers={detail.deleteBlockers}
          fakeData={fake}
        />
      </div>
    </div>
  )
}
