'use client'

import { useState } from 'react'

export default function AdsOptOutButton() {
  const [optedOut, setOptedOut] = useState(false)

  return (
    <button
      type="button"
      className="mt-3 rounded-full border border-[#111111] px-4 py-2 text-sm font-semibold text-[#111111] hover:bg-white"
      onClick={() => {
        const currentlyOut = Boolean(window.servaiaAdsOptedOut?.() ?? optedOut)
        const next = !currentlyOut
        window.servaiaSetAdsOptOut?.(next)
        setOptedOut(next)
      }}
    >
      {optedOut ? 'Allow ads cookies again' : 'Opt out of ads cookies'}
    </button>
  )
}

declare global {
  interface Window {
    servaiaGetAttribution?: () => Record<string, string>
    servaiaTrackSignup?: (eventId: string) => void
    servaiaSetAdsOptOut?: (on: boolean) => void
    servaiaAdsOptedOut?: () => boolean
    fbq?: (...args: unknown[]) => void
  }
}
