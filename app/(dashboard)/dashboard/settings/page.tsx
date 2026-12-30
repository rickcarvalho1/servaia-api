import Link from 'next/link'

const LINKS = [
  ['Business', '/dashboard/settings/business'],
  ['Services and prices', '/dashboard/settings/services'],
  ['Raise prices', '/dashboard/settings/raise-prices'],
  ['Team', '/dashboard/team'],
  ['Payouts', '/dashboard/settings/stripe-connect'],
  ['Plan', '/dashboard/billing'],
  ['Notifications', '/dashboard/settings/notifications'],
  ['Time zone', '/dashboard/settings/timezone'],
  ['Reminders', '/dashboard/settings/reminders'],
  ['Tips', '/dashboard/settings/tips'],
  ['Cancellation fee', '/dashboard/settings/cancellation'],
  ['Refer a business', '/dashboard/settings/refer'],
]

export default function SettingsPage() {
  return (
    <div className="sv-page space-y-3">
      <h1 className="sv-title">Settings</h1>
      {LINKS.map(([label, href]) => (
        <Link key={href} href={href} className="sv-card block font-semibold">{label}</Link>
      ))}
    </div>
  )
}
