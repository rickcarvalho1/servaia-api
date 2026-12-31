'use client'

import { useState } from 'react'
import SampleCardFields from '@/components/ui/SampleCardFields'
import SmsOptIn from '@/components/ui/SmsOptIn'

const BUSINESS = 'Maple Street Cleaning'

export default function SampleQuotePage() {
  const [consent, setConsent] = useState(false)
  const [smsOptIn, setSmsOptIn] = useState(false)
  const [smsPhone, setSmsPhone] = useState('')

  return (
    <div className="min-h-screen bg-gray-50 flex items-start justify-center p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <img src="/logo-icon-192.png" alt="Powered by Servaia" className="mx-auto h-6 w-6" />
        </div>
        <div className="rounded-2xl bg-white shadow-sm border border-gray-100 px-5 py-7 sm:px-6">
          <div className="space-y-5">
            <div>
              <p className="text-xs uppercase tracking-widest text-gray-400">Quote from</p>
              <h1 className="text-xl font-bold text-[var(--foreground)]">{BUSINESS}</h1>
              <p className="text-sm text-gray-500 mt-1">Prepared for Jordan Lee</p>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span>Standard home cleaning</span>
                <span className="font-mono">$165.00</span>
              </div>
              <div className="flex justify-between text-sm font-semibold border-t pt-2">
                <span>Total</span>
                <span className="font-mono">$165.00</span>
              </div>
            </div>
            <label className="flex items-start gap-3 text-xs text-gray-600 leading-relaxed">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
              <span>
                I approve this quote. I authorize {BUSINESS} to charge the saved card for any remaining balance when the work is marked complete.
                Payouts to the business take about 2 business days.
              </span>
            </label>
            <SmsOptIn businessName={BUSINESS} checked={smsOptIn} onChecked={setSmsOptIn} phoneOnFile phone={smsPhone} onPhone={setSmsPhone} />
            <SampleCardFields />
            <button type="button" className="w-full rounded-xl bg-[var(--foreground)] text-white py-3.5 text-sm font-semibold">
              Approve and save card
            </button>
            <button type="button" className="w-full text-sm text-gray-500 underline">
              Decline this quote
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
