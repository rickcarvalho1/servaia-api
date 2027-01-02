'use client'

import { useEffect, useState } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import OnboardingTip from '@/components/OnboardingTip'

export default function PaymentsPage() {
  const supabase = createClient()
  const router = useRouter()
  const [company, setCompany] = useState<any>(null)
  const [businessId, setBusinessId] = useState<string>('')
  const [payments, setPayments] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [redirecting, setRedirecting] = useState(false)
  const [showSetup, setShowSetup] = useState(false)
  const [setupSaving, setSetupSaving] = useState(false)
  const searchParams = useSearchParams()
  const success = searchParams.get('success') === 'true'
  const [firstRun, setFirstRun] = useState(false)

  const [taxEnabled, setTaxEnabled] = useState(false)
  const [taxPercentage, setTaxPercentage] = useState('0')

  useEffect(() => {
    setFirstRun(searchParams.get('first') === '1' || sessionStorage.getItem('servaia_first_run') === '1')
  }, [searchParams])

  useEffect(() => {
    async function load() {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) { setError('Please sign in'); return }

        const { data: member, error: memberError } = await supabase
          .from('team_members')
          .select('service_companies(id, name, stripe_account_id, stripe_connect_status, tax_enabled, tax_percentage, subscription_status, timezone)')
          .eq('user_id', user.id)
          .eq('active', true)
          .single()

        if (memberError || !member) throw new Error('Unable to load business')

        const co = member.service_companies as any
        setCompany(co)
        setBusinessId(co.id)
        setTaxEnabled(co.tax_enabled || false)
        setTaxPercentage(String(co.tax_percentage || '0'))

        if (success && searchParams.get('first') !== '1' && sessionStorage.getItem('servaia_first_run') !== '1') setShowSetup(true)
        if (success && (searchParams.get('first') === '1' || sessionStorage.getItem('servaia_first_run') === '1') && (co.stripe_connect_status === 'active')) {
          router.replace('/dashboard/customers/new?first=1')
          return
        }

        const { data: paymentsData } = await supabase
          .from('payments')
          .select('id, amount, surcharge_amount, payment_status, completed_at, customers(full_name), job_services(name, price_charged)')
          .eq('business_id', co.id)
          .in('payment_status', ['charged', 'succeeded'])
          .order('completed_at', { ascending: false })

        setPayments(paymentsData || [])
      } catch (err: any) {
        setError(err.message)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [supabase, success])

  async function handleConnect() {
    setRedirecting(true)
    setError(null)
    try {
      const res = await fetch('/api/stripe/connect/create', { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Unable to create Stripe link')
      window.location.href = data.url
    } catch (err: any) {
      setError(err.message)
      setRedirecting(false)
    }
  }

  async function handleSaveSetup() {
    setSetupSaving(true)
    try {
      await supabase.from('service_companies').update({
        tax_enabled: taxEnabled,
        tax_percentage: parseFloat(taxPercentage) || 0,
      }).eq('id', businessId)
      setShowSetup(false)
      router.replace(firstRun ? '/dashboard/customers/new?first=1' : '/dashboard/settings/stripe-connect')
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSetupSaving(false)
    }
  }

  if (loading) return <div className="sv-page sv-muted">Loading payouts…</div>
  if (error) return <div className="sv-page sv-error">{error}</div>

  const status = company?.stripe_connect_status || 'pending'
  const connected = !!company?.stripe_account_id

  const totalRevenue = payments.reduce((s, p) => s + Number(p.amount || 0), 0)
  const timeZone = company?.timezone || 'America/New_York'
  const monthNow = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit' }).format(new Date())
  const monthRevenue = payments
    .filter(p => p.completed_at && new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit' }).format(new Date(p.completed_at)) === monthNow)
    .reduce((s, p) => s + Number(p.amount || 0), 0)
  const [yearNow, monthNowNum] = monthNow.split('-').map(Number)
  const lastMonthDate = new Date(Date.UTC(yearNow, monthNowNum - 2, 1))
  const lastMonthKey = `${lastMonthDate.getUTCFullYear()}-${String(lastMonthDate.getUTCMonth() + 1).padStart(2, '0')}`
  const lastMonthRevenue = payments
    .filter(p => p.completed_at && new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit' }).format(new Date(p.completed_at)) === lastMonthKey)
    .reduce((s, p) => s + Number(p.amount || 0), 0)

  return (
    <div className="sv-page space-y-4">

      {/* Post-Stripe Setup Modal */}
      {showSetup && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="sv-card max-w-md w-full space-y-4">
            <div>
              <h2 className="text-xl font-bold">Stripe connected</h2>
              <p className="sv-muted text-sm mt-1">Set sales tax if you collect it, then start charging.</p>
            </div>
            <div className="space-y-3">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <p className="font-semibold">Sales tax</p>
                  <p className="sv-muted text-sm">Collect sales tax on services if required in your state</p>
                </div>
                <button onClick={() => setTaxEnabled(!taxEnabled)}
                  className={`relative w-11 h-6 rounded-full transition-colors ${taxEnabled ? 'bg-[var(--accent)]' : 'bg-[var(--line)]'}`}>
                  <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${taxEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                </button>
              </div>
              {taxEnabled && (
                <div className="flex items-center gap-2">
                  <input type="number" step="0.1" min="0" max="20" value={taxPercentage}
                    onChange={e => setTaxPercentage(e.target.value)}
                    className="sv-input w-24" />
                  <span className="sv-muted text-sm">% sales tax rate</span>
                </div>
              )}
              <p className="sv-muted text-sm">NH, FL, and TX have no sales tax on most services. Check your state's rules.</p>
            </div>
            <button onClick={handleSaveSetup} disabled={setupSaving} className="sv-btn sv-btn-primary w-full">
              {setupSaving ? 'Saving…' : firstRun ? 'Save and add a customer' : 'Save and go to Home'}
            </button>
            <button onClick={() => { setShowSetup(false); router.replace('/dashboard/settings/stripe-connect') }} className="text-sm underline">
              Skip for now
            </button>
          </div>
        </div>
      )}

      <h1 className="sv-title">{firstRun ? 'Connect payouts' : 'Payouts'}</h1>
      <p className="sv-muted text-sm">{firstRun ? 'Connect your bank to get paid. Stripe handles this securely. Takes a few minutes.' : 'Your transaction history and payment settings.'}</p>
      <OnboardingTip />

      {firstRun ? (
        <div className="space-y-3">
          {status === 'active' ? (
            <Link href="/dashboard/customers/new?first=1" className="sv-btn sv-btn-primary w-full">Add a customer</Link>
          ) : (
            <button onClick={handleConnect} disabled={redirecting} className="sv-btn sv-btn-primary w-full">
              {redirecting ? 'Opening…' : 'Connect payouts'}
            </button>
          )}
          <Link href="/dashboard/customers/new?first=1" className="block text-center text-sm underline sv-muted">Skip for now</Link>
          {status === 'restricted' && (
            <p className="sv-error">Your Stripe account is restricted. Complete the remaining requirements to resume payouts.</p>
          )}
        </div>
      ) : (
      <div className="sv-card space-y-3">
        <p className="font-semibold">{connected ? 'Stripe connected' : 'Stripe not connected'}</p>
        <p className="sv-muted text-sm">
          {connected
            ? (status === 'active' ? 'Payouts active' : 'Setup incomplete')
            : 'Connect your bank account to receive payouts'}
        </p>
        <button onClick={handleConnect} disabled={redirecting} className="sv-btn sv-btn-primary">
          {connected ? status === 'active' ? 'Manage account' : 'Complete setup' : 'Connect payouts'}
        </button>
        {status === 'restricted' && (
          <p className="sv-error">Your Stripe account is restricted. Complete the remaining requirements to resume payouts.</p>
        )}
      </div>
      )}

      {!firstRun && <div className="sv-card space-y-4">
        <h2 className="font-semibold">Payment settings</h2>
        <div className="flex items-center justify-between gap-4">
          <div className="flex-1">
            <p className="font-semibold">Sales tax</p>
            <p className="sv-muted text-sm">Collect sales tax on services if required in your state</p>
            {taxEnabled && (
              <div className="flex items-center gap-2 mt-2">
                <input type="number" step="0.1" min="0" max="20" value={taxPercentage}
                  onChange={e => setTaxPercentage(e.target.value)}
                  className="sv-input w-24" />
                <span className="sv-muted text-sm">%</span>
              </div>
            )}
          </div>
          <button onClick={() => setTaxEnabled(!taxEnabled)}
            className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${taxEnabled ? 'bg-[var(--accent)]' : 'bg-[var(--line)]'}`}>
            <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${taxEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
          </button>
        </div>
        <button onClick={handleSaveSetup} disabled={setupSaving} className="sv-btn sv-btn-primary">
          {setupSaving ? 'Saving…' : 'Save settings'}
        </button>
      </div>}

      {!firstRun && <>
      <div className="sv-card">
        <p className="sv-muted text-sm">Total collected</p>
        <p className="text-2xl font-bold">${totalRevenue.toFixed(2)}</p>
        <p className="sv-muted text-sm">{payments.length} {payments.length === 1 ? 'transaction' : 'transactions'}</p>
      </div>
      <div className="sv-card">
        <p className="sv-muted text-sm">This month</p>
        <p className="text-2xl font-bold">${monthRevenue.toFixed(2)}</p>
      </div>
      <div className="sv-card">
        <p className="sv-muted text-sm">Last month</p>
        <p className="text-2xl font-bold">${lastMonthRevenue.toFixed(2)}</p>
      </div>

      <div className="sv-card space-y-3">
        <h2 className="font-semibold">Transaction history</h2>
        {payments.length === 0 ? <p className="sv-muted text-sm">No transactions yet.</p> : payments.map(p => (
          <div key={p.id} className="border-t border-[var(--line)] pt-3">
            <div className="flex justify-between">
              <span className="font-semibold">{(p.customers as any)?.full_name || 'Unknown'}</span>
              <span className="font-semibold">${Number(p.amount).toFixed(2)}</span>
            </div>
            <p className="sv-muted text-sm">{(p.job_services as any[])?.map((s: any) => s.name).join(', ') || '—'} · {p.completed_at ? new Date(p.completed_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—'}</p>
          </div>
        ))}
      </div>
      </>}
    </div>
  )
}