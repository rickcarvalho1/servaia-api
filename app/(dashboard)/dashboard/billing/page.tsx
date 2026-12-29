'use client'

import { Suspense, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter, useSearchParams } from 'next/navigation'
import { Check, CreditCard } from 'lucide-react'

export default function BillingPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-[#6B7490]">Loading billing…</div>}>
      <BillingPageInner />
    </Suspense>
  )
}

function BillingPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [status, setStatus] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const supabase = createClient()

  useEffect(() => {
    loadStatus()
  }, [])

  async function loadStatus() {
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        router.push('/login')
        return
      }
      const res = await fetch('/api/billing/status')
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not load billing')
      setStatus(data)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function startCheckout() {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/billing/checkout', { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not start checkout')
      if (data.url) window.location.href = data.url
    } catch (err: any) {
      setError(err.message)
      setBusy(false)
    }
  }

  async function openPortal() {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/billing/portal', { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not open billing portal')
      if (data.url) window.location.href = data.url
    } catch (err: any) {
      setError(err.message)
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-slate rounded w-1/3"></div>
          <div className="h-20 bg-slate rounded"></div>
        </div>
      </div>
    )
  }

  const pro = Boolean(status?.proActive)

  return (
    <div className="p-6 max-w-4xl">
      <h1 className="text-3xl font-bold mb-8">Billing</h1>

      {searchParams.get('upgraded') === '1' && (
        <div className="mb-6 p-4 bg-green-50 border border-green-200 rounded-lg text-green-800">
          Servaia Pro is active. Recurring billing, invoices, retries, review requests, and ACH are unlocked.
        </div>
      )}

      {error && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg">
          <p className="font-semibold text-red-900">{error}</p>
        </div>
      )}

      <div className="mb-8 p-6 border border-slate rounded-lg space-y-4">
        <div className="flex items-center gap-3">
          <Check className="w-6 h-6 text-green-500" />
          <div>
            <h2 className="text-xl font-semibold">Current plan</h2>
            <p className="text-green-600 font-semibold">
              {pro ? 'Servaia Pro — $99/month' : 'Servaia Free — $0/month'}
            </p>
            {status?.subscriptionStatus && pro && (
              <p className="text-sm text-mist">Subscription status: {status.subscriptionStatus}</p>
            )}
            {status?.currentPeriodEnd && (
              <p className="text-sm text-mist">
                Current period ends {new Date(status.currentPeriodEnd).toLocaleDateString()}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="mb-8 grid gap-6 md:grid-cols-2">
        <div className="p-6 border border-slate rounded-lg space-y-3">
          <h2 className="text-xl font-semibold">Free</h2>
          <p className="text-2xl font-bold">$0/month</p>
          <ul className="text-sm space-y-1 text-mist">
            <li>Up to 10 customers</li>
            <li>Card on file and job-done charging</li>
            <li>Card fee 3.5% + $0.30, absorbed by the business</li>
          </ul>
        </div>
        <div className="p-6 border border-gold rounded-lg bg-slate/50 space-y-3">
          <h2 className="text-xl font-semibold">Servaia Pro</h2>
          <p className="text-2xl font-bold">$99/month</p>
          <ul className="text-sm space-y-1">
            <li>Unlimited customers</li>
            <li>Recurring service billing</li>
            <li>Batch invoicing</li>
            <li>Failed-payment retries</li>
            <li>Automatic Google review requests</li>
            <li>ACH bank payments</li>
          </ul>
        </div>
      </div>

      <div className="mb-8 p-6 border border-gold rounded-lg bg-slate/50 space-y-4">
        <div className="flex items-start gap-3">
          <CreditCard className="w-6 h-6 text-gold flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <h2 className="text-xl font-semibold mb-3">Processing fees</h2>
            <div className="space-y-2 mb-4">
              <div className="flex justify-between">
                <span>Card fee:</span>
                <span className="font-semibold">3.5% + $0.30</span>
              </div>
              <div className="flex justify-between">
                <span>ACH fee (Pro, proposed):</span>
                <span className="font-semibold">1% + $0.80</span>
              </div>
              <div className="text-sm text-mist mt-3 pt-3 border-t border-slate">
                <p>Your business absorbs the processing fee. Customers are charged the job total.</p>
                <p>Card charges happen when the job is marked done. Bank payouts follow Stripe’s standard schedule, usually about 2 business days, and longer for a new account’s first payout.</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {status?.canManageBilling && (
        <div className="mb-8 flex flex-wrap gap-3">
          {!pro && (
            <button onClick={startCheckout} disabled={busy}
              className="px-5 py-3 bg-[#0E1117] text-white font-semibold rounded-lg disabled:opacity-50">
              {busy ? 'Redirecting…' : 'Upgrade to Pro — $99/month'}
            </button>
          )}
          {pro && (
            <button onClick={openPortal} disabled={busy}
              className="px-5 py-3 bg-[#0E1117] text-white font-semibold rounded-lg disabled:opacity-50">
              {busy ? 'Redirecting…' : 'Manage or cancel subscription'}
            </button>
          )}
        </div>
      )}

      <div className="p-4 bg-mist/10 border border-mid rounded-lg text-sm text-mist">
        <p className="font-semibold mb-2">Questions about billing?</p>
        <p>Email <a href={`mailto:${process.env.NEXT_PUBLIC_SUPPORT_EMAIL || 'support@servaiapay.com'}`} className="underline">{process.env.NEXT_PUBLIC_SUPPORT_EMAIL || 'support@servaiapay.com'}</a> or <a href="https://calendly.com/rick-servaiapay" className="underline">book a call</a>.</p>
      </div>
    </div>
  )
}
