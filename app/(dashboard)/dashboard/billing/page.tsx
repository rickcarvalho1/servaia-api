'use client'

import { Suspense, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter, useSearchParams } from 'next/navigation'

export default function BillingPage() {
  return (
    <Suspense fallback={<div className="sv-page sv-muted">Loading billing…</div>}>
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
      <div className="sv-page sv-muted">Loading billing…</div>
    )
  }

  const pro = Boolean(status?.proActive)

  return (
    <div className="sv-page space-y-4">
      <h1 className="sv-title">Billing</h1>

      {searchParams.get('upgraded') === '1' && (
        <div className="sv-card">
          Servaia Pro is active. Recurring billing, invoices, retries, review requests, and ACH are unlocked.
        </div>
      )}

      {error && <p className="sv-error">{error}</p>}

      <div className="sv-card space-y-2">
        <h2 className="font-semibold">Current plan</h2>
        <p className="font-semibold">{pro ? 'Servaia Pro — $99/month' : 'Servaia Free — $0/month'}</p>
        {status?.subscriptionStatus && pro && (
          <p className="sv-muted text-sm">Subscription status: {status.subscriptionStatus}</p>
        )}
        {status?.currentPeriodEnd && (
          <p className="sv-muted text-sm">Current period ends {new Date(status.currentPeriodEnd).toLocaleDateString()}</p>
        )}
      </div>

      <div className="sv-card space-y-2">
        <h2 className="font-semibold">Free</h2>
        <p className="text-2xl font-bold">$0/month</p>
        <p className="sv-muted text-sm">Up to 10 customers. Card on file and job-done charging. Card fee 3.5% + $0.30, absorbed by the business.</p>
      </div>
      <div className="sv-card space-y-2">
        <h2 className="font-semibold">Servaia Pro</h2>
        <p className="text-2xl font-bold">$99/month</p>
        <p className="sv-muted text-sm">Unlimited customers, recurring billing, batch invoicing, failed-payment retries, Google review requests, and bank payments.</p>
      </div>

      <div className="sv-card space-y-2">
        <h2 className="font-semibold">Processing fees</h2>
        <div className="flex justify-between"><span>Card fee</span><span className="font-semibold">3.5% + $0.30</span></div>
        <div className="flex justify-between"><span>ACH fee (Pro)</span><span className="font-semibold">1% + $0.50</span></div>
        <p className="sv-muted text-sm">Your business absorbs the processing fee. Customers are charged the job total.</p>
        <p className="sv-muted text-sm">Card charges happen when the job is marked done. Bank payouts follow Stripe’s standard schedule, usually about 2 business days, and longer for a new account’s first payout.</p>
      </div>

      {status?.canManageBilling && (
        <div className="sv-action">
          {!pro && (
            <button onClick={startCheckout} disabled={busy} className="sv-btn sv-btn-primary w-full">
              {busy ? 'Redirecting…' : 'Upgrade to Pro'}
            </button>
          )}
          {pro && (
            <button onClick={openPortal} disabled={busy} className="sv-btn sv-btn-primary w-full">
              {busy ? 'Redirecting…' : 'Manage subscription'}
            </button>
          )}
        </div>
      )}

      <div className="sv-card text-sm">
        <p className="font-semibold mb-2">Questions about billing?</p>
        <p>Email <a href={`mailto:${process.env.NEXT_PUBLIC_SUPPORT_EMAIL || 'support@servaiapay.com'}`} className="underline">{process.env.NEXT_PUBLIC_SUPPORT_EMAIL || 'support@servaiapay.com'}</a> or <a href="https://calendly.com/rick-servaiapay" className="underline">book a call</a>.</p>
      </div>
    </div>
  )
}
