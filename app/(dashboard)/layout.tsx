import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import Sidebar from '@/components/ui/Sidebar'
import ConnectBanner from '@/components/ui/ConnectBanner'
import InstallPrompt from '@/components/InstallPrompt'
import TimezoneSync from '@/components/ui/TimezoneSync'
import { localPreviewEnabled } from '@/lib/local-preview'
import Link from 'next/link'
import ServaiaLogo from '@/components/ui/ServaiaLogo'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const preview = localPreviewEnabled()
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: member } = await supabase
    .from('team_members')
    .select('*, service_companies(id, name, company_name, logo_url, trade, stripe_connect_status, trial_ends_at, subscription_status)')
    .eq('user_id', user.id)
    .eq('active', true)
    .single()

  if (!member || !member.service_companies) redirect('/login')

  const company = member.service_companies as any
  const stripeConnected = (company.stripe_connect_status || 'pending') === 'active'

  const appUser = {
    id: user.id,
    email: user.email || '',
    businessId: company.id,
    businessName: company.company_name || company.name || 'Your business',
    logoUrl: company.logo_url || undefined,
    fullName: member.full_name || user.email || 'User',
    role: member.role || 'member',
    stripeConnectStatus: company.stripe_connect_status || 'pending',
  }

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--background)]">
      <TimezoneSync />
      <Sidebar user={appUser} />
      <main className="flex-1 overflow-y-auto pb-20 lg:pb-0">
        <div className="lg:hidden px-4 pt-4 flex items-center justify-between gap-3">
          <ServaiaLogo />
          <Link href="/dashboard/settings" className="sv-btn sv-btn-secondary" aria-label="Settings">Settings</Link>
        </div>
        {preview && (
          <div className="bg-[#fff8e8] text-[#6b4f1d] px-4 py-2 text-sm">Local preview with fake data. No live payments.</div>
        )}
        <ConnectBanner connected={stripeConnected} />
        {children}
      </main>
      <InstallPrompt />
    </div>
  )
}
