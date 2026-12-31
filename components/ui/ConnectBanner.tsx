'use client'

import { usePathname } from 'next/navigation'

export default function ConnectBanner({ connected }: { connected: boolean }) {
  const pathname = usePathname()
  if (connected || pathname.startsWith('/dashboard/settings/stripe-connect') || pathname.startsWith('/dashboard/customers/new')) return null
  return (
    <div className="border-b border-[var(--line)] bg-white px-6 py-4">
      <p className="text-sm">
        Connect payouts to get paid.
        <a href="/dashboard/settings/stripe-connect" className="font-semibold underline ml-2">Connect payouts</a>
      </p>
    </div>
  )
}
