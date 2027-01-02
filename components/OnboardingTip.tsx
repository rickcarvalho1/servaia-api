'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { buildOnboardingSteps, onboardingProgress, onboardingTipForPath, shouldShowOnboarding } from '@/lib/onboarding'

export default function OnboardingTip() {
  const pathname = usePathname()
  const supabase = createClient()
  const [tip, setTip] = useState<{ title: string; body: string } | null>(null)

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase
        .from('team_members')
        .select('role, service_companies(id, name, company_name, stripe_connect_status, stripe_account_id, onboarding_dismissed)')
        .eq('user_id', user.id)
        .single()
      const company = member?.service_companies as any
      if (!company?.id) return
      const [{ data: services }, { data: customers }, { data: paid }] = await Promise.all([
        supabase.from('services').select('id').eq('business_id', company.id).eq('active', true).limit(1),
        supabase.from('customers').select('id').eq('business_id', company.id).limit(1),
        supabase.from('payments').select('id').eq('business_id', company.id).in('payment_status', ['charged', 'succeeded', 'paid', 'partial']).limit(1),
      ])
      const steps = buildOnboardingSteps({
        company,
        serviceCount: services?.length ?? 0,
        customerCount: customers?.length ?? 0,
        paidCount: paid?.length ?? 0,
      })
      const progress = onboardingProgress(steps)
      if (!shouldShowOnboarding({ role: member?.role, dismissed: Boolean(company.onboarding_dismissed), allDone: progress.allDone })) {
        setTip(null)
        return
      }
      setTip(onboardingTipForPath(pathname, progress.nextStep))
    }
    load()
  }, [pathname])

  if (!tip) return null
  return (
    <div className="sv-card space-y-1">
      <p className="font-semibold">{tip.title}</p>
      <p className="sv-muted text-sm">{tip.body}</p>
    </div>
  )
}
