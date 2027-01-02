'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { groupedServicesForTrades, joinTrades, TRADES } from '@/lib/starter-services'
import ServaiaLogo from '@/components/ui/ServaiaLogo'

type DraftService = { name: string; price: string; unit: string; checked: boolean; trade: string }

const OWNER_STEPS: Step[] = ['account', 'business', 'categories', 'services', 'plan']

const TIMEZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Phoenix',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
]

type Step = 'account' | 'business' | 'categories' | 'services' | 'plan' | 'invite'

function PasswordStrength({ password }: { password: string }) {
  if (!password) return null
  const rules = [
    { label: '8+ characters', ok: password.length >= 8 },
    { label: 'Uppercase letter', ok: /[A-Z]/.test(password) },
    { label: 'Number', ok: /[0-9]/.test(password) },
  ]
  return (
    <div className="mt-2 space-y-1">
      {rules.map((rule) => (
        <p key={rule.label} className={`text-sm ${rule.ok ? 'text-[var(--accent)]' : 'sv-muted'}`}>{rule.label}</p>
      ))}
    </div>
  )
}

export default function SignupForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const supabase = createClient()

  const [step, setStep] = useState<Step>('account')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [inviteToken, setInviteToken] = useState<string | null>(null)
  const [inviteData, setInviteData] = useState<{ business_id: string; role: string; email: string } | null>(null)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [bizName, setBizName] = useState('')
  const [ownerName, setOwnerName] = useState('')
  const [phone, setPhone] = useState('')
  const [timezone, setTimezone] = useState('America/New_York')
  const [trades, setTrades] = useState<string[]>([])
  const [services, setServices] = useState<DraftService[]>([])
  const [customName, setCustomName] = useState('')
  const [customPrice, setCustomPrice] = useState('')
  const [customUnit, setCustomUnit] = useState('job')
  const [plan, setPlan] = useState<'free' | 'pro'>('free')
  const [referralCode, setReferralCode] = useState(() => (searchParams.get('ref') || '').toUpperCase())

  useEffect(() => {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone
    setTimezone(TIMEZONES.includes(detected) ? detected : 'America/New_York')
    const ref = searchParams.get('ref')
    if (ref) setReferralCode(ref.toUpperCase())
    const invite = searchParams.get('invite')
    if (invite) {
      setInviteToken(invite)
      loadInvite(invite)
    }
  }, [searchParams])

  async function loadInvite(token: string) {
    try {
      const res = await fetch(`/api/onboarding/invite?token=${encodeURIComponent(token)}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Invalid invite link')
      setInviteData({ business_id: data.business_id, role: data.role, email: data.email })
      setEmail(data.email || '')
      setStep('account')
    } catch (err: any) {
      setError(err.message)
    }
  }

  function getPasswordError(): string | null {
    if (password.length < 8) return 'Password must be at least 8 characters'
    if (!/[A-Z]/.test(password)) return 'Password must include at least one uppercase letter'
    if (!/[0-9]/.test(password)) return 'Password must include at least one number'
    return null
  }

  function toggleTrade(trade: string) {
    setTrades((current) => current.includes(trade) ? current.filter((item) => item !== trade) : [...current, trade])
  }

  function goToServices() {
    if (!trades.length) {
      setError('Pick at least one category')
      return
    }
    setServices(groupedServicesForTrades(trades).flatMap((group) => group.services.map((service) => ({ ...service, price: String(service.price), trade: group.trade }))))
    setError(null)
    setStep('services')
  }

  function addCustomService() {
    const name = customName.trim()
    const price = Number(customPrice)
    if (!name || !(price > 0)) {
      setError('Add a service name and price')
      return
    }
    setServices((current) => [...current, { name, price: String(price), unit: customUnit.trim() || 'job', checked: true, trade: 'Added services' }])
    setCustomName('')
    setCustomPrice('')
    setCustomUnit('job')
    setError(null)
  }

  async function finishSignup() {
    setLoading(true)
    setError(null)
    try {
      const { data: authData, error: authErr } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: ownerName } },
      })
      if (authErr || !authData.user) throw new Error(authErr?.message || 'Signup failed')

      const chosen = services
        .filter((service) => service.checked && service.name.trim() && Number(service.price) > 0)
        .map((service) => ({ name: service.name.trim(), price: Number(service.price), unit: service.unit.trim() || 'job' }))
      const onboardRes = await fetch('/api/onboarding/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(inviteData
          ? { inviteToken, ownerName, phone }
          : {
              companyName: bizName,
              ownerName,
              phone,
              trades,
              trade: joinTrades(trades),
              industry: joinTrades(trades),
              services: chosen,
              timezone,
              plan,
              referralCode,
              attribution: window.servaiaGetAttribution?.(),
            }),
      })
      const onboardData = await onboardRes.json()
      if (!onboardRes.ok) throw new Error(onboardData.error || 'Could not finish signup')

      if (!inviteData && onboardData.conversionEventId) {
        window.servaiaTrackSignup?.(onboardData.conversionEventId)
      }

      if (inviteData) {
        router.push('/dashboard')
        router.refresh()
        return
      }

      sessionStorage.setItem('servaia_first_run', '1')
      if (plan === 'pro') {
        const checkout = await fetch('/api/billing/checkout', { method: 'POST' })
        const checkoutData = await checkout.json()
        if (checkout.ok && checkoutData.url) {
          window.location.href = checkoutData.url
          return
        }
      }
      router.push('/dashboard/settings/stripe-connect?first=1')
      router.refresh()
    } catch (err: any) {
      setError(err.message)
      setLoading(false)
    }
  }

  const passwordsMatch = confirmPw && password !== confirmPw
  const stepNumber = inviteData ? (step === 'invite' ? 2 : 1) : Math.max(1, OWNER_STEPS.indexOf(step) + 1)
  const stepTotal = inviteData ? 2 : OWNER_STEPS.length
  const serviceGroups = useMemo(() => {
    const order = [...trades, 'Added services']
    return order.map((trade) => ({
      trade,
      rows: services.map((service, index) => ({ service, index })).filter((row) => row.service.trade === trade),
    })).filter((group) => group.rows.length > 0 || group.trade === 'Other')
  }, [services, trades])

  function setGroupChecked(trade: string, checked: boolean) {
    setServices((current) => current.map((service) => service.trade === trade ? { ...service, checked } : service))
  }

  return (
    <div className="min-h-screen bg-[var(--background)] py-6">
      <div className="sv-page space-y-5">
        <div>
          <ServaiaLogo />
          <h1 className="sv-title mt-1">{inviteData ? 'Join the team' : 'Start your business'}</h1>
          {!(inviteToken && error && !inviteData) && (
            <div className="mt-3 space-y-2">
              <p className="text-sm font-semibold">Step {stepNumber} of {stepTotal}</p>
              <div className="flex gap-2" aria-hidden="true">
                {Array.from({ length: stepTotal }, (_, index) => (
                  <span key={index} className={`h-2 flex-1 rounded-full ${index < stepNumber ? 'bg-[var(--accent)]' : 'bg-[var(--line)]'}`} />
                ))}
              </div>
            </div>
          )}
        </div>

        {inviteToken && error && !inviteData && (
          <div className="sv-card space-y-3">
            <p className="sv-error">{error}</p>
            <Link href="/signup" className="sv-btn sv-btn-secondary w-full">Start a new business instead</Link>
          </div>
        )}

        {step === 'account' && !(inviteToken && error && !inviteData) && (
          <form className="sv-card space-y-4" onSubmit={(e) => {
            e.preventDefault()
            const pwError = getPasswordError()
            if (pwError) { setError(pwError); return }
            if (password !== confirmPw) { setError('Passwords do not match'); return }
            setError(null)
            setStep(inviteData ? 'invite' : 'business')
          }}>
            <label className="block text-sm">Email
              <input className="sv-input mt-1" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required disabled={!!inviteData?.email} />
            </label>
            <label className="block text-sm">Password
              <input className="sv-input mt-1" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              <PasswordStrength password={password} />
            </label>
            <label className="block text-sm">Confirm password
              <input className="sv-input mt-1" type="password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} required />
            </label>
            {!inviteData && (
              <label className="block text-sm">Referral code
                <input className="sv-input mt-1" value={referralCode} onChange={(e) => setReferralCode(e.target.value.toUpperCase())} placeholder="Optional" autoCapitalize="characters" />
              </label>
            )}
            {passwordsMatch && <p className="sv-error">Passwords do not match</p>}
            {error && <p className="sv-error">{error}</p>}
            <button className="sv-btn sv-btn-primary w-full" type="submit">Continue</button>
          </form>
        )}

        {step === 'business' && (
          <form className="sv-card space-y-4" onSubmit={(e) => {
            e.preventDefault()
            setError(null)
            setStep('categories')
          }}>
            <label className="block text-sm">Business name
              <input className="sv-input mt-1" value={bizName} onChange={(e) => setBizName(e.target.value)} required />
            </label>
            <label className="block text-sm">Your name
              <input className="sv-input mt-1" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} required />
            </label>
            <label className="block text-sm">Phone
              <input className="sv-input mt-1" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required />
            </label>
            <label className="block text-sm">Time zone
              <select className="sv-input mt-1" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                {[timezone, ...TIMEZONES.filter((zone) => zone !== timezone)].map((zone) => (
                  <option key={zone} value={zone}>{zone.replace('_', ' ')}</option>
                ))}
              </select>
            </label>
            {error && <p className="sv-error">{error}</p>}
            <div className="flex gap-3">
              <button type="button" className="sv-btn sv-btn-secondary flex-1" onClick={() => setStep('account')}>Back</button>
              <button className="sv-btn sv-btn-primary flex-[2]" type="submit">Continue</button>
            </div>
          </form>
        )}

        {step === 'categories' && (
          <div className="sv-card space-y-3">
            <p className="sv-muted text-sm">Pick every category you work in. You can choose more than one.</p>
            {TRADES.map((trade) => (
              <button key={trade} type="button" className={`sv-pick ${trades.includes(trade) ? 'sv-pick-on' : ''}`} onClick={() => toggleTrade(trade)}>
                {trade}
              </button>
            ))}
            {error && <p className="sv-error">{error}</p>}
            <div className="flex gap-3 pt-2">
              <button type="button" className="sv-btn sv-btn-secondary flex-1" onClick={() => setStep('business')}>Back</button>
              <button type="button" className="sv-btn sv-btn-primary flex-[2]" onClick={goToServices}>Continue</button>
            </div>
          </div>
        )}

        {step === 'services' && (
          <div className="space-y-4 pb-24 lg:pb-0">
            <p className="sv-muted text-sm">Check the services you offer. Uncheck anything you do not do. Prices and units can be edited.</p>
            {serviceGroups.length === 0 && <p className="sv-empty">No starter services for this category. Add the ones you offer.</p>}
            {serviceGroups.map((group) => {
              const allOn = group.rows.length > 0 && group.rows.every((row) => row.service.checked)
              return (
                <div key={group.trade} className="sv-card sv-services-card space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="font-semibold">{group.trade}</h2>
                    {group.rows.length > 0 && (
                      <button type="button" className="text-sm underline" onClick={() => setGroupChecked(group.trade, !allOn)}>
                        {allOn ? 'Select none' : 'Select all'}
                      </button>
                    )}
                  </div>
                  {group.rows.map(({ service, index }) => (
                    <div key={`${service.name}-${index}`} className="sv-service-row">
                      <input type="checkbox" checked={service.checked} aria-label={service.name} onChange={(e) => setServices((current) => current.map((row, i) => i === index ? { ...row, checked: e.target.checked } : row))} />
                      <input className="sv-input sv-service-name" value={service.name} onChange={(e) => setServices((current) => current.map((row, i) => i === index ? { ...row, name: e.target.value } : row))} />
                      <label className="flex items-center gap-0.5">
                        <span className="sv-muted text-xs">$</span>
                        <input className="sv-input" inputMode="decimal" aria-label={`${service.name} price`} value={service.price} onChange={(e) => setServices((current) => current.map((row, i) => i === index ? { ...row, price: e.target.value } : row))} />
                      </label>
                      <input className="sv-input" aria-label={`${service.name} unit`} value={service.unit} onChange={(e) => setServices((current) => current.map((row, i) => i === index ? { ...row, unit: e.target.value } : row))} />
                    </div>
                  ))}
                </div>
              )
            })}
            <div className="sv-card space-y-3">
              <h2 className="font-semibold">Add a service</h2>
              <input className="sv-input" placeholder="Service name" value={customName} onChange={(e) => setCustomName(e.target.value)} />
              <div className="grid grid-cols-2 gap-2">
                <input className="sv-input" placeholder="Price" inputMode="decimal" value={customPrice} onChange={(e) => setCustomPrice(e.target.value)} />
                <input className="sv-input" placeholder="Unit" value={customUnit} onChange={(e) => setCustomUnit(e.target.value)} />
              </div>
              <button type="button" className="sv-btn sv-btn-secondary w-full" onClick={addCustomService}>Add a service</button>
            </div>
            <p className="sv-muted text-sm">You can change these anytime in Settings, Services and prices. Customer-specific prices can be set later.</p>
            {error && <p className="sv-error">{error}</p>}
            <div className="sv-signup-action">
              <div className="flex gap-3">
                <button type="button" className="sv-btn sv-btn-secondary flex-1" onClick={() => setStep('categories')}>Back</button>
                <button type="button" className="sv-btn sv-btn-primary flex-[2]" onClick={() => { setError(null); setStep('plan') }}>Continue</button>
              </div>
            </div>
          </div>
        )}

        {step === 'plan' && (
          <div className="space-y-4">
            <button type="button" className={`sv-card w-full text-left ${plan === 'free' ? 'sv-pick-on' : ''}`} onClick={() => setPlan('free')}>
              <p className="font-semibold">Free · $0 a month</p>
              <p className="text-sm mt-1">Up to 10 customers, quotes and card payments</p>
            </button>
            <button type="button" className={`sv-card w-full text-left ${plan === 'pro' ? 'sv-pick-on' : ''}`} onClick={() => setPlan('pro')}>
              <p className="font-semibold">Pro · $99 a month</p>
              <ul className="text-sm mt-2 space-y-1">
                <li>Unlimited customers</li>
                <li>Repeat billing and batch invoicing</li>
                <li>Bank payments</li>
                <li>Review requests</li>
              </ul>
            </button>
            {error && <p className="sv-error">{error}</p>}
            <div className="flex gap-3">
              <button type="button" className="sv-btn sv-btn-secondary flex-1" onClick={() => setStep('services')}>Back</button>
              <button type="button" className="sv-btn sv-btn-primary flex-[2]" disabled={loading} onClick={finishSignup}>{loading ? 'Setting up…' : 'Create account'}</button>
            </div>
          </div>
        )}

        {step === 'invite' && (
          <form className="sv-card space-y-4" onSubmit={(e) => { e.preventDefault(); finishSignup() }}>
            <label className="block text-sm">Your name
              <input className="sv-input mt-1" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} required />
            </label>
            <label className="block text-sm">Phone
              <input className="sv-input mt-1" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required />
            </label>
            <p className="sv-muted text-sm">You will be added to the team after signup.</p>
            {error && <p className="sv-error">{error}</p>}
            <div className="flex gap-3">
              <button type="button" className="sv-btn sv-btn-secondary flex-1" onClick={() => setStep('account')}>Back</button>
              <button className="sv-btn sv-btn-primary flex-[2]" disabled={loading} type="submit">{loading ? 'Joining…' : 'Join team'}</button>
            </div>
          </form>
        )}

        <p className="text-center text-sm sv-muted">
          Already have an account? <Link href="/login" className="font-semibold text-[var(--accent)]">Sign in</Link>
        </p>
      </div>
    </div>
  )
}
