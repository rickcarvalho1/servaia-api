'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import type { AdminDashboardData } from '@/lib/admin-data'
import ServaiaLogo from '@/components/ui/ServaiaLogo'
import {
  feeSourceLabel,
  formatUsdFromCents,
  matchesBusinessFilters,
  type SetupStatus,
} from '@/lib/admin-metrics'

function formatDate(date?: string | null) {
  if (!date) return 'None yet'
  return new Date(date).toLocaleDateString()
}

function planLabel(plan: 'free' | 'pro') {
  return plan === 'pro' ? 'Pro' : 'Free'
}

export default function AdminPanel({
  data,
  fakeData = false,
}: {
  data: AdminDashboardData
  fakeData?: boolean
}) {
  const [search, setSearch] = useState('')
  const [plan, setPlan] = useState<'all' | 'free' | 'pro'>('all')
  const [setup, setSetup] = useState<'all' | SetupStatus>('all')

  const businesses = useMemo(
    () => data.businesses.filter((row) => matchesBusinessFilters(row, { search, plan, setup })),
    [data.businesses, search, plan, setup],
  )

  const overview = data.overview

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <header className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-3"><ServaiaLogo /></div>
          <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">Owner admin</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Who needs help, and how Servaia is doing
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">
            Free is $0 with 10 customers. Pro is $99 a month. This page is only for the Servaia owner.
          </p>
          {fakeData ? (
            <p className="mt-3 rounded-2xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Showing clearly fake local data for screen checks. These are not real businesses.
            </p>
          ) : null}
          <p className="mt-3 text-sm">
            <Link href="/admin/attribution" className="font-medium text-slate-900 underline">
              Signup attribution by ad source
            </Link>
          </p>
        </header>

        <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <MetricCard label="Businesses" value={String(overview.totalBusinesses)} hint={`${overview.freeCount} Free, ${overview.proCount} Pro`} />
          <MetricCard
            label="Pro monthly revenue"
            value={formatUsdFromCents(overview.mrrCents)}
            hint={`${overview.payingProCount} paying Pro subscription${overview.payingProCount === 1 ? '' : 's'}`}
          />
          <MetricCard label="Processed this month" value={formatUsdFromCents(overview.volumeThisMonthCents)} hint="Successful payments, refunds left out" />
          <MetricCard label="Processed all time" value={formatUsdFromCents(overview.volumeAllTimeCents)} hint="Successful payments, refunds left out" />
        </section>

        <section className="grid gap-3 md:grid-cols-2">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">Servaia fees this month</p>
            <p className="mt-3 text-3xl font-semibold text-slate-900">{formatUsdFromCents(overview.feesCollectedThisMonthCents)}</p>
            <p className="mt-1 text-sm text-slate-600">Fees collected from successful payments</p>
            <p className="mt-4 text-2xl font-semibold text-slate-900">{formatUsdFromCents(overview.feesAfterStripeThisMonthCents)}</p>
            <p className="mt-1 text-sm text-slate-600">Left after estimated Stripe costs</p>
            <p className="mt-3 text-sm text-slate-500">{feeSourceLabel(overview.feeSourceThisMonth)}.</p>
            {overview.refundsThisMonthCount > 0 ? (
              <p className="mt-2 text-sm text-slate-500">
                {overview.refundsThisMonthCount} refund{overview.refundsThisMonthCount === 1 ? '' : 's'} this month {overview.refundsThisMonthCount === 1 ? 'is' : 'are'} left out of these totals.
              </p>
            ) : null}
          </div>
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">Plans</p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-slate-50 p-4">
                <p className="text-sm text-slate-500">Free</p>
                <p className="mt-1 text-2xl font-semibold text-slate-900">{overview.freeCount}</p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-4">
                <p className="text-sm text-slate-500">Pro</p>
                <p className="mt-1 text-2xl font-semibold text-slate-900">{overview.proCount}</p>
              </div>
            </div>
            <p className="mt-3 text-sm text-slate-500">
              Pro count includes businesses that still have Pro access. Monthly revenue counts only paid Pro subscriptions.
            </p>
          </div>
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold text-slate-900">Needs attention</h2>
          <p className="mt-1 text-sm text-slate-500">Plain list of businesses that may need a call or a check.</p>
          <div className="mt-4 space-y-3">
            {data.attention.length === 0 ? (
              <p className="text-sm text-slate-600">Nothing needs attention right now.</p>
            ) : (
              data.attention.map((item) => (
                <Link
                  key={item.id}
                  href={`/admin/company/${item.businessId}`}
                  className="block rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3"
                >
                  <p className="text-sm font-semibold text-slate-900">{item.businessName}</p>
                  <p className="mt-1 text-sm text-slate-700">{item.message}</p>
                </Link>
              ))
            )}
          </div>
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold text-slate-900">Businesses</h2>
          <p className="mt-1 text-sm text-slate-500">Search by name or owner. Filter by plan and payout setup.</p>

          <div className="mt-4 grid gap-3 md:grid-cols-3">
            <label className="block text-sm text-slate-700">
              Search
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Business, owner, email, or phone"
                className="mt-1 w-full rounded-2xl border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm text-slate-700">
              Plan
              <select
                value={plan}
                onChange={(event) => setPlan(event.target.value as 'all' | 'free' | 'pro')}
                className="mt-1 w-full rounded-2xl border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="all">All plans</option>
                <option value="free">Free</option>
                <option value="pro">Pro</option>
              </select>
            </label>
            <label className="block text-sm text-slate-700">
              Payout setup
              <select
                value={setup}
                onChange={(event) => setSetup(event.target.value as 'all' | SetupStatus)}
                className="mt-1 w-full rounded-2xl border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="all">All setup statuses</option>
                <option value="not_connected">Payouts not connected</option>
                <option value="pending">Setup started, not finished</option>
                <option value="restricted">Stripe needs more information</option>
                <option value="ready">Payouts ready</option>
              </select>
            </label>
          </div>

          <div className="mt-5 space-y-3 md:hidden">
            {businesses.map((business) => (
              <Link
                key={business.id}
                href={`/admin/company/${business.id}`}
                className="block rounded-2xl border border-slate-200 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900">{business.name}</p>
                    <p className="mt-1 text-sm text-slate-600">{business.ownerName || 'No owner name'} · {business.ownerEmail || 'No email'}</p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">{planLabel(business.plan)}</span>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-sm text-slate-700">
                  <div>
                    <dt className="text-slate-500">Customers</dt>
                    <dd>{business.customerLabel}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Payouts</dt>
                    <dd>{business.setupLabel}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Last charge</dt>
                    <dd>{formatDate(business.lastSuccessfulChargeAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Signed up</dt>
                    <dd>{formatDate(business.signupAt)}</dd>
                  </div>
                </dl>
                {business.ownerPhone ? <p className="mt-2 text-sm text-slate-600">{business.ownerPhone}</p> : null}
              </Link>
            ))}
          </div>

          <div className="mt-5 hidden overflow-x-auto md:block">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-3 py-3 font-medium text-slate-600">Business</th>
                  <th className="px-3 py-3 font-medium text-slate-600">Plan</th>
                  <th className="px-3 py-3 font-medium text-slate-600">Customers</th>
                  <th className="px-3 py-3 font-medium text-slate-600">Payouts</th>
                  <th className="px-3 py-3 font-medium text-slate-600">Last charge</th>
                  <th className="px-3 py-3 font-medium text-slate-600">Signed up</th>
                  <th className="px-3 py-3 font-medium text-slate-600">Owner</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {businesses.map((business) => (
                  <tr key={business.id}>
                    <td className="px-3 py-3">
                      <Link href={`/admin/company/${business.id}`} className="font-medium text-slate-900 hover:underline">
                        {business.name}
                      </Link>
                    </td>
                    <td className="px-3 py-3 text-slate-900">{planLabel(business.plan)}</td>
                    <td className="px-3 py-3 text-slate-900">{business.customerLabel}</td>
                    <td className="px-3 py-3 text-slate-900">{business.setupLabel}</td>
                    <td className="px-3 py-3 text-slate-900">{formatDate(business.lastSuccessfulChargeAt)}</td>
                    <td className="px-3 py-3 text-slate-900">{formatDate(business.signupAt)}</td>
                    <td className="px-3 py-3 text-slate-900">
                      <div>{business.ownerName || 'No owner name'}</div>
                      <div className="text-slate-500">{business.ownerEmail || 'No email'}</div>
                      <div className="text-slate-500">{business.ownerPhone || 'No phone'}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {businesses.length === 0 ? (
            <p className="mt-4 text-sm text-slate-600">No businesses match that search or filter.</p>
          ) : null}
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold text-slate-900">SMS usage</h2>
          <p className="mt-1 text-sm text-slate-500">Reminder and on-the-way texts this month, and emails sent after the monthly cap.</p>
          {(data.smsUsage || []).length === 0 ? (
            <p className="mt-4 text-sm text-slate-600">No SMS usage yet.</p>
          ) : (
            <div className="mt-4 space-y-2">
              {(data.smsUsage || []).map((row) => (
                <p key={`${row.businessName}-${row.month}`} className="text-sm text-slate-700">{row.businessName} · {row.month} · {row.smsCount} texts · {row.emailFallbackCount} email fallbacks</p>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold text-slate-900">Referrals</h2>
          <p className="mt-1 text-sm text-slate-500">Referrer, referred business, status, and when the reward was applied.</p>
          {(data.referrals || []).length === 0 ? (
            <p className="mt-4 text-sm text-slate-600">No referrals yet.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-3 py-3 font-medium text-slate-600">Referrer</th>
                    <th className="px-3 py-3 font-medium text-slate-600">Referred</th>
                    <th className="px-3 py-3 font-medium text-slate-600">Status</th>
                    <th className="px-3 py-3 font-medium text-slate-600">Reward applied</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(data.referrals || []).map((row) => (
                    <tr key={row.id}>
                      <td className="px-3 py-3 text-slate-900">{row.referrerName}</td>
                      <td className="px-3 py-3 text-slate-900">{row.referredName}</td>
                      <td className="px-3 py-3 text-slate-900">{row.status}</td>
                      <td className="px-3 py-3 text-slate-900">{formatDate(row.rewardAppliedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

function MetricCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-3 text-3xl font-semibold text-slate-900">{value}</p>
      <p className="mt-2 text-sm text-slate-500">{hint}</p>
    </div>
  )
}
