'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import { loadStripe, StripeElementsOptions } from '@stripe/stripe-js'
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js'
import SmsOptIn from '@/components/ui/SmsOptIn'

const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!)

function money(cents: number) {
  return `$${(Number(cents || 0) / 100).toFixed(2)}`
}

type QuoteView = {
  status: string
  businessName: string
  customerName: string
  notes: string | null
  expiresAt: string | null
  lines: Array<{ description: string; quantity: number; unitPriceCents: number; lineTotalCents: number }>
  totalCents: number
  depositCents: number
  remainingCents: number
  depositRequired: boolean
  cardOnFile: boolean
  cardLabel: string | null
  payoutsReady?: boolean
  hasPhone?: boolean
}

function CardForm({
  token,
  quote,
  consent,
  mode,
  smsOptIn,
  smsPhone,
  onDone,
}: {
  token: string
  quote: QuoteView
  consent: boolean
  mode: 'setup' | 'deposit'
  smsOptIn: boolean
  smsPhone: string
  onDone: () => void
}) {
  const stripe = useStripe()
  const elements = useElements()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!stripe || !elements || submitting) return
    if (!consent) {
      setError('Please confirm consent before continuing.')
      return
    }

    setSubmitting(true)
    setError(null)

    if (mode === 'setup') {
      const { error: confirmError, setupIntent } = await stripe.confirmSetup({
        elements,
        redirect: 'if_required',
      })
      if (confirmError) {
        setError(confirmError.message || 'The card could not be saved.')
        setSubmitting(false)
        return
      }
      if (setupIntent?.status === 'requires_action') {
        setError('This card needs authentication. Complete the bank prompt, then try again.')
        setSubmitting(false)
        return
      }
      const res = await fetch('/api/quotes/public/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, setupIntentId: setupIntent?.id, consent: true, smsOptIn, smsPhone }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Could not approve this quote.')
        setSubmitting(false)
        return
      }
      onDone()
      return
    }

    const { error: confirmError, paymentIntent } = await stripe.confirmPayment({
      elements,
      redirect: 'if_required',
    })
    if (confirmError) {
      setError(confirmError.message || 'The deposit payment failed.')
      setSubmitting(false)
      return
    }
    if (paymentIntent?.status === 'requires_action') {
      setError('This card needs authentication. Complete the bank prompt, then try again.')
      setSubmitting(false)
      return
    }
    const res = await fetch('/api/quotes/public/confirm-deposit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, paymentIntentId: paymentIntent?.id, smsOptIn, smsPhone }),
    })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'The deposit could not be confirmed.')
      setSubmitting(false)
      return
    }
    onDone()
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <PaymentElement options={{ layout: 'tabs' }} />
      {error && <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{error}</div>}
      <button
        type="submit"
        disabled={submitting || !stripe || !consent}
        className="w-full rounded-xl bg-[var(--foreground)] text-white py-3.5 text-sm font-semibold disabled:opacity-50"
      >
        {submitting
          ? 'Working…'
          : mode === 'deposit'
            ? `Pay ${money(quote.depositCents)} deposit and approve`
            : 'Approve and save card'}
      </button>
    </form>
  )
}

export default function PublicQuotePage() {
  const params = useParams()
  const token = params.token as string
  const [state, setState] = useState<'loading' | 'ready' | 'approved' | 'declined' | 'expired' | 'invalid' | 'done'>('loading')
  const [quote, setQuote] = useState<QuoteView | null>(null)
  const [error, setError] = useState('')
  const [consent, setConsent] = useState(false)
  const [smsOptIn, setSmsOptIn] = useState(false)
  const [smsPhone, setSmsPhone] = useState('')
  const [preview, setPreview] = useState(false)
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    async function load() {
      const res = await fetch(`/api/quotes/public?token=${encodeURIComponent(token)}`)
      const data = await res.json()
      if (data.quote) setQuote(data.quote)
      if (!res.ok) {
        setState((data.state as any) || 'invalid')
        setError(data.error || 'This quote link is invalid.')
        return
      }
      setQuote(data.quote)
      setState(data.state === 'approved' ? 'approved' : 'ready')
    }
    load()
  }, [token])

  useEffect(() => {
    async function prepare() {
      if (state !== 'ready' || !quote) return
      const chargeDepositNow = quote.depositRequired && quote.payoutsReady !== false
      const path = chargeDepositNow ? '/api/quotes/public/deposit-intent' : '/api/quotes/public/setup-intent'
      if (chargeDepositNow && !consent) return
      const res = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, consent: quote.depositRequired ? consent : true }),
      })
      const data = await res.json()
      if (data.alreadyApproved) {
        setState('approved')
        return
      }
      if (!res.ok) {
        setError(data.error || 'Unable to start payment.')
        return
      }
      if (data.clientSecret) setClientSecret(data.clientSecret)
      setPreview(Boolean(data.preview))
    }
    prepare()
  }, [state, quote, token, consent])

  const elementsOptions: StripeElementsOptions | undefined = useMemo(() => {
    if (!clientSecret) return undefined
    return {
      clientSecret,
      appearance: { theme: 'stripe', variables: { colorPrimary: 'var(--foreground)', borderRadius: '10px' } },
    }
  }, [clientSecret])

  async function approveExistingCard() {
    if (!consent || busy) return
    setBusy(true)
    setError('')
    const res = await fetch('/api/quotes/public/approve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, consent: true, smsOptIn, smsPhone }),
    })
    const data = await res.json()
    setBusy(false)
    if (!res.ok) {
      setError(data.error || 'Could not approve this quote.')
      return
    }
    setState('done')
  }

  async function decline() {
    if (busy) return
    setBusy(true)
    const res = await fetch('/api/quotes/public/decline', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
    const data = await res.json()
    setBusy(false)
    if (!res.ok) {
      setError(data.error || 'Could not decline this quote.')
      return
    }
    setState('declined')
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-start sm:items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <img src="/logo-icon-192.png" alt="Powered by Servaia" className="mx-auto h-6 w-6" />
        </div>
        <div className="rounded-2xl bg-white shadow-sm border border-gray-100 px-5 py-7 sm:px-6">
          {state === 'loading' && <p className="text-sm text-gray-400 text-center py-8">Loading quote…</p>}

          {state === 'invalid' && <Status title="Invalid link" message={error || 'This quote link is invalid or no longer active.'} />}
          {state === 'expired' && <Status title="Quote expired" message={error || 'This quote link has expired. Ask the business to send a new quote.'} />}
          {state === 'declined' && <Status title="Quote declined" message="This quote was declined. No card was charged." />}
          {(state === 'approved' || state === 'done') && (
            <Status
              title="Quote approved"
              message="The business can schedule the work. Any remaining balance is charged only after the job is marked complete."
            />
          )}

          {state === 'ready' && quote && (
            <div className="space-y-5">
              <div>
                <p className="text-xs uppercase tracking-widest text-gray-400">Quote from</p>
                <h1 className="text-xl font-bold text-[var(--foreground)]">{quote.businessName}</h1>
                {quote.customerName && <p className="text-sm text-gray-500 mt-1">Prepared for {quote.customerName}</p>}
              </div>

              <div className="space-y-2">
                {quote.lines.map((line, index) => (
                  <div key={index} className="flex justify-between text-sm">
                    <span>{line.description}{line.quantity !== 1 ? ` × ${line.quantity}` : ''}</span>
                    <span className="font-mono">{money(line.lineTotalCents)}</span>
                  </div>
                ))}
                <div className="flex justify-between text-sm font-semibold border-t pt-2">
                  <span>Total</span>
                  <span className="font-mono">{money(quote.totalCents)}</span>
                </div>
                {quote.depositRequired && (
                  <>
                    <div className="flex justify-between text-sm">
                      <span>Deposit due now</span>
                      <span className="font-mono">{money(quote.depositCents)}</span>
                    </div>
                    <div className="flex justify-between text-sm text-gray-500">
                      <span>Remaining after the job is done</span>
                      <span className="font-mono">{money(quote.remainingCents)}</span>
                    </div>
                  </>
                )}
              </div>

              {quote.notes && <p className="text-sm text-gray-500">{quote.notes}</p>}

              <label className="flex items-start gap-3 text-xs text-gray-600 leading-relaxed">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
                <span>
                  I approve this quote. I authorize {quote.businessName} to
                  {quote.depositRequired && quote.payoutsReady !== false ? ` charge a ${money(quote.depositCents)} deposit now and ` : ' '}
                  charge the saved card for any remaining balance when the work is marked complete.
                  Payouts to the business take about 2 business days.
                </span>
              </label>

              <SmsOptIn
                businessName={quote.businessName}
                checked={smsOptIn}
                onChecked={setSmsOptIn}
                phoneOnFile={quote.hasPhone !== false}
                phone={smsPhone}
                onPhone={setSmsPhone}
              />

              {error && <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{error}</div>}

              {quote.depositRequired && quote.payoutsReady === false && (
                <p className="text-sm text-gray-600">Save a card to approve. The deposit will be collected when the business can accept payments.</p>
              )}

              {(quote.payoutsReady === false || !quote.depositRequired) && quote.cardOnFile && (
                <button
                  onClick={approveExistingCard}
                  disabled={!consent || busy}
                  className="w-full rounded-xl bg-[var(--foreground)] text-white py-3.5 text-sm font-semibold disabled:opacity-50"
                >
                  {busy ? 'Approving…' : `Approve with ${quote.cardLabel || 'card on file'}`}
                </button>
              )}

              {preview && (
                <p className="text-sm text-gray-500">Sample card form for preview. Saving a card does not charge it until the work is done.</p>
              )}

              {!preview && clientSecret && elementsOptions && ((quote.depositRequired && quote.payoutsReady !== false) || !quote.cardOnFile) && (
                <Elements stripe={stripePromise} options={elementsOptions}>
                  <CardForm
                    token={token}
                    quote={quote}
                    consent={consent}
                    mode={quote.depositRequired && quote.payoutsReady !== false ? 'deposit' : 'setup'}
                    smsOptIn={smsOptIn}
                    smsPhone={smsPhone}
                    onDone={() => setState('done')}
                  />
                </Elements>
              )}

              <button onClick={decline} disabled={busy} className="w-full text-sm text-gray-500 underline">
                Decline this quote
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function Status({ title, message }: { title: string; message: string }) {
  return (
    <div className="text-center space-y-3 py-4">
      <h2 className="text-lg font-bold text-[var(--foreground)]">{title}</h2>
      <p className="text-sm text-gray-600">{message}</p>
    </div>
  )
}
