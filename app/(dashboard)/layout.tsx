import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import Sidebar from '@/components/ui/Sidebar'
import InstallPrompt from '@/components/InstallPrompt'
import TimezoneSync from '@/components/ui/TimezoneSync'
import { localPreviewEnabled, previewMembership } from '@/lib/local-preview'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const preview = localPreviewEnabled()
  const supabase = await createClient()
  const { data: { user } } = preview ? { data: { user: { id: previewMembership().user.id, email: previewMembership().email } } } : await supabase.auth.getUser()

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
        {preview && (
          <div className="bg-[#fff8e8] text-[#6b4f1d] px-4 py-2 text-sm">Local preview with fake data. No live payments.</div>
        )}
        {!stripeConnected && (
          <div className="border-b border-[var(--line)] bg-white px-6 py-4">
            <p className="text-sm">
              Connect payouts to get paid.
              <a href="/dashboard/settings/stripe-connect" className="font-semibold underline ml-2">Connect payouts</a>
            </p>
          </div>
        )}
        {children}
      </main>
      <InstallPrompt />
    </div>
  )
}
