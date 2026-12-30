import Link from 'next/link'
import ReferralCard from '@/components/ui/ReferralCard'

export default function ReferSettingsPage() {
  return (
    <div className="sv-page space-y-4">
      <Link href="/dashboard/settings" className="text-sm sv-muted">Settings</Link>
      <h1 className="sv-title">Refer a business</h1>
      <ReferralCard />
    </div>
  )
}
