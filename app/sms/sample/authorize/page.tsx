'use client'

import { useState } from 'react'
import SampleCardFields from '@/components/ui/SampleCardFields'
import SmsOptIn from '@/components/ui/SmsOptIn'

const BUSINESS = 'Maple Street Cleaning'
const CUSTOMER = 'Jordan Lee'

export default function SampleAuthorizePage() {
  const [smsOptIn, setSmsOptIn] = useState(false)
  const [smsPhone, setSmsPhone] = useState('')
  const [standingTip, setStandingTip] = useState('none')

  return (
    <div className="min-h-screen bg-gray-50 flex items-start justify-center p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <img src="/logo-icon-192.png" alt="Powered by Servaia" className="mx-auto h-6 w-6" />
        </div>
        <div className="rounded-2xl bg-white shadow-sm border border-gray-100 px-6 py-8">
          <div className="mb-6 space-y-1 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--foreground)]">
              <svg className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
              </svg>
            </div>
            <h1 className="text-xl font-bold text-[var(--foreground)]">Save a payment method on file</h1>
            <p className="text-sm text-gray-500">Hi {CUSTOMER} 👋</p>
            <p className="text-sm text-gray-500">
              {BUSINESS} uses Servaia to charge for completed services. Save a card, or a bank account if offered, for seamless billing.
            </p>
          </div>
          <div className="space-y-6">
            <SampleCardFields />
            <label className="block text-sm">
              Tip every visit
              <select className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-3" value={standingTip} onChange={(e) => setStandingTip(e.target.value)}>
                <option value="none">None</option>
                <option value="10">10%</option>
                <option value="15">15%</option>
                <option value="20">20%</option>
                <option value="custom">Custom</option>
              </select>
            </label>
            <SmsOptIn businessName={BUSINESS} checked={smsOptIn} onChecked={setSmsOptIn} phoneOnFile phone={smsPhone} onPhone={setSmsPhone} />
            <button type="button" className="w-full rounded-xl bg-[var(--foreground)] text-white py-3.5 text-sm font-semibold tracking-wide">
              Save payment method securely
            </button>
            <p className="text-center text-xs text-gray-400">
              Your card or bank account is encrypted and stored securely via Stripe.
              <br />
              You will only be charged after a completed service. Bank payments can take a few business days to settle.
            </p>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-center gap-4 text-xs text-gray-400">
          <span>SSL encrypted</span>
          <span>·</span>
          <span>Powered by Stripe</span>
          <span>·</span>
          <span>PCI compliant</span>
        </div>
      </div>
    </div>
  )
}
