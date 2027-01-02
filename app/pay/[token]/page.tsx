'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { loadStripe } from '@stripe/stripe-js'
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js'
import SmsOptIn from '@/components/ui/SmsOptIn'
import CustomTipField from '@/components/ui/CustomTipField'
import { resolveCustomTip, tipAmountCents, type CustomTipMode } from '@/lib/tips'

function selectedTipCents(amount: string, tipChoice: string, customTip: string, customMode: CustomTipMode) {
  const jobCents = Math.round(Number(amount || 0) * 100)
  if (tipChoice === 'none') return { ok: true as const, cents: 0 }
  if (tipChoice === 'custom') return resolveCustomTip(jobCents, { mode: customMode, value: customTip })
  return { ok: true as const, cents: tipAmountCents(jobCents, { percent: Number(tipChoice) }) }
}

const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || 'pk_test_preview')

function CardForm({
  token,
  businessName,
  phoneOnFile,
  amount,
  tipsEnabled,
  tipPercents,
  onSaved,
}: {
  token: string
  businessName: string
  phoneOnFile: boolean
  amount: string
  tipsEnabled: boolean
  tipPercents: number[]
  onSaved: () => void
}) {
  const stripe = useStripe()
  const elements = useElements()
  const [consent, setConsent] = useState(false)
  const [smsOptIn, setSmsOptIn] = useState(false)
  const [smsPhone, setSmsPhone] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [tipChoice, setTipChoice] = useState('none')
  const [customTip, setCustomTip] = useState('')
  const [customMode, setCustomMode] = useState<CustomTipMode>('dollar')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!consent) {
      setError('Agree to save the card. Saving it does not charge it.')
      return
    }
    const tip = selectedTipCents(amount, tipChoice, customTip, customMode)
    if (!tip.ok) {
      setError(tip.error)
      return
    }
    if (!stripe || !elements) return
    setBusy(true)
    const result = await stripe.confirmSetup({ elements, redirect: 'if_required' })
    if (result.error) {
      setError(result.error.message || 'The card was not saved.')
      setBusy(false)
      return
    }
    const res = await fetch('/api/auth/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, setupIntentId: result.setupIntent?.id, smsOptIn, smsPhone, tipCents: tip.cents }),
    })
    if (!res.ok) {
      const data = await res.json()
      setError(data.error || 'The card was not saved.')
      setBusy(false)
      return
    }
    onSaved()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <PaymentElement />
      {tipsEnabled && (
        <div className="space-y-2">
          <p className="font-semibold">Add a tip?</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`sv-btn ${tipChoice === 'none' ? 'sv-btn-primary' : 'sv-btn-secondary'}`} onClick={() => setTipChoice('none')}>No tip</button>
            {tipPercents.map((percent) => (
              <button key={percent} type="button" className={`sv-btn ${tipChoice === String(percent) ? 'sv-btn-primary' : 'sv-btn-secondary'}`} onClick={() => setTipChoice(String(percent))}>{percent}%</button>
            ))}
            <button type="button" className={`sv-btn ${tipChoice === 'custom' ? 'sv-btn-primary' : 'sv-btn-secondary'}`} onClick={() => setTipChoice('custom')}>Custom</button>
          </div>
          {tipChoice === 'custom' && (
            <CustomTipField
              jobAmountCents={Math.round(Number(amount || 0) * 100)}
              mode={customMode}
              value={customTip}
              onMode={setCustomMode}
              onValue={setCustomTip}
            />
          )}
        </div>
      )}
      <label className="flex gap-2 text-sm">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        I agree to save this card for this business. Saving it does not charge it. The card is charged only after the job is done.
      </label>
      <SmsOptIn businessName={businessName} checked={smsOptIn} onChecked={setSmsOptIn} phoneOnFile={phoneOnFile} phone={smsPhone} onPhone={setSmsPhone} />
      {error && <p className="sv-error">{error}</p>}
      <button className="sv-btn sv-btn-primary w-full" disabled={busy}>{busy ? 'Saving…' : 'Save card'}</button>
    </form>
  )
}

export default function PayPage() {
  const params = useParams()
  const token = params.token as string
  const [info, setInfo] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)
  const [secret, setSecret] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [consent, setConsent] = useState(false)
  const [tipChoice, setTipChoice] = useState('none')
  const [customTip, setCustomTip] = useState('')
  const [customMode, setCustomMode] = useState<CustomTipMode>('dollar')
  const [standing, setStanding] = useState('none')
  const [smsOptIn, setSmsOptIn] = useState(false)
  const [smsPhone, setSmsPhone] = useState('')
  const [tipError, setTipError] = useState<string | null>(null)

  async function load() {
    const res = await fetch(`/api/pay/${token}`)
    const data = await res.json()
    if (!res.ok) {
      setError(data.error === 'expired' ? 'This code has expired. Ask for a new one.' : data.error === 'used' ? 'This code was already used.' : 'This code is not valid.')
      return
    }
    setInfo(data)
    setSaved(Boolean(data.cardSaved))
  }

  useEffect(() => {
    load()
    const timer = setInterval(load, 2500)
    return () => clearInterval(timer)
  }, [token])

  useEffect(() => {
    if (!info || info.preview || saved) return
    fetch('/api/stripe/setup-intent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payToken: token }),
    }).then((res) => res.json()).then((data) => setSecret(data.clientSecret || null)).catch(() => setSecret(null))
  }, [info, saved, token])

  async function previewSave() {
    if (!consent) return
    const tip = selectedTipCents(info.amount, tipChoice, customTip, customMode)
    if (!tip.ok) {
      setTipError(tip.error)
      return
    }
    setTipError(null)
    const res = await fetch(`/api/pay/${token}/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        consent: true,
        smsOptIn,
        smsPhone,
        tipCents: tip.cents,
        standingTipPercent: standing === 'none' || standing === 'custom' ? null : Number(standing),
      }),
    })
    const data = await res.json()
    if (res.ok) {
      setSaved(true)
      load()
    } else {
      setError(data.error === 'used' ? 'This code was already used.' : data.error || 'The card was not saved.')
    }
  }

  if (error) return <div className="sv-page"><p className="sv-error">{error}</p></div>
  if (!info) return <div className="sv-page sv-muted">Loading…</div>

  return (
    <div className="sv-page space-y-4">
      <h1 className="sv-title">{info.businessName}</h1>
      {info.paid ? (
        <div className="sv-card space-y-2">
          <p className="text-2xl font-bold">Paid</p>
          <p>{info.services || 'Service'}</p>
          <p className="text-3xl font-bold">${info.amount}</p>
          {info.cardBrand && info.cardLast4 && <p>{info.cardBrand} ending in {info.cardLast4}</p>}
          {info.paidDate && <p>{info.paidDate}</p>}
        </div>
      ) : (
        <div className="sv-card space-y-2">
          <p>{info.services || 'Service'}</p>
          <p className="text-3xl font-bold">${info.amount}</p>
        </div>
      )}
      {info.paid ? null : info.processing ? (
        <div className="sv-card"><p className="font-semibold">Processing</p></div>
      ) : info.failed ? (
        <div className="sv-card"><p className="font-semibold">The card was declined</p><p className="sv-muted text-sm">This job is not paid.</p></div>
      ) : saved ? (
        <div className="sv-card"><p className="font-semibold">Card saved</p><p className="sv-muted text-sm">You have not been charged yet.</p></div>
      ) : info.preview ? (
        <div className="sv-card space-y-3">
          <p className="text-sm">Saving this card does not charge it. The card is charged only after the job is done.</p>
          {info.tipsEnabled && (
            <div className="space-y-2">
              <p className="font-semibold">Add a tip?</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={`sv-btn ${tipChoice === 'none' ? 'sv-btn-primary' : 'sv-btn-secondary'}`} onClick={() => setTipChoice('none')}>No tip</button>
                {(info.tipPercents || [15, 20, 25]).map((percent: number) => (
                  <button key={percent} type="button" className={`sv-btn ${tipChoice === String(percent) ? 'sv-btn-primary' : 'sv-btn-secondary'}`} onClick={() => setTipChoice(String(percent))}>{percent}%</button>
                ))}
                <button type="button" className={`sv-btn ${tipChoice === 'custom' ? 'sv-btn-primary' : 'sv-btn-secondary'}`} onClick={() => setTipChoice('custom')}>Custom</button>
              </div>
              {tipChoice === 'custom' && (
                <CustomTipField
                  jobAmountCents={Math.round(Number(info.amount || 0) * 100)}
                  mode={customMode}
                  value={customTip}
                  onMode={setCustomMode}
                  onValue={setCustomTip}
                />
              )}
            </div>
          )}
          <label className="block text-sm">Tip every visit
            <select className="sv-input mt-1" value={standing} onChange={(e) => setStanding(e.target.value)}>
              <option value="none">None</option>
              <option value="10">10%</option>
              <option value="15">15%</option>
              <option value="20">20%</option>
            </select>
          </label>
          {info.policyLine && <p className="text-sm">{info.policyLine}</p>}
          <label className="flex gap-2 text-sm">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            I agree to save this card for {info.businessName}.
          </label>
          <SmsOptIn businessName={info.businessName} checked={smsOptIn} onChecked={setSmsOptIn} phoneOnFile={info.hasPhone !== false} phone={smsPhone} onPhone={setSmsPhone} />
          {tipError && <p className="sv-error">{tipError}</p>}
          <button className="sv-btn sv-btn-primary w-full" disabled={!consent} onClick={previewSave}>Save card</button>
        </div>
      ) : secret ? (
        <Elements stripe={stripePromise} options={{ clientSecret: secret }}>
          <CardForm
            token={token}
            businessName={info.businessName}
            phoneOnFile={info.hasPhone !== false}
            amount={info.amount}
            tipsEnabled={Boolean(info.tipsEnabled)}
            tipPercents={info.tipPercents || [15, 20, 25]}
            onSaved={() => { setSaved(true); load() }}
          />
        </Elements>
      ) : (
        <p className="sv-muted">Loading the card form…</p>
      )}
    </div>
  )
}
