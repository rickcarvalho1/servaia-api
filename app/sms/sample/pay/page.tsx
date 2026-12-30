'use client'

import { useState } from 'react'
import SampleCardFields from '@/components/ui/SampleCardFields'
import SmsOptIn from '@/components/ui/SmsOptIn'

const BUSINESS = 'Maple Street Cleaning'

export default function SamplePayPage() {
  const [consent, setConsent] = useState(false)
  const [smsOptIn, setSmsOptIn] = useState(false)
  const [smsPhone, setSmsPhone] = useState('')

  return (
    <div className="sv-page space-y-4">
      <h1 className="sv-title">{BUSINESS}</h1>
      <div className="sv-card space-y-2">
        <p>Standard home cleaning</p>
        <p className="text-3xl font-bold">$165.00</p>
      </div>
      <div className="sv-card">
        <div className="space-y-4">
          <SampleCardFields />
          <label className="flex gap-2 text-sm">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            I agree to save this card for this business. Saving it does not charge it. The card is charged only after the job is done.
          </label>
          <SmsOptIn businessName={BUSINESS} checked={smsOptIn} onChecked={setSmsOptIn} phoneOnFile phone={smsPhone} onPhone={setSmsPhone} />
          <button type="button" className="sv-btn sv-btn-primary w-full">Save card</button>
        </div>
      </div>
    </div>
  )
}
