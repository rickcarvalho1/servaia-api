'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import {
  buildOnboardingSteps,
  onboardingProgress,
  shouldShowOnboarding,
  type OnboardingStep,
} from '@/lib/onboarding'

export default function OnboardingChecklist() {
  const supabase = createClient()
  const [steps, setSteps] = useState<OnboardingStep[]>([])
  const [loading, setLoading] = useState(true)
  const [visible, setVisible] = useState(false)
  const [businessId, setBusinessId] = useState('')
  const [quoteCount, setQuoteCount] = useState(0)
  const [repeatCount, setRepeatCount] = useState(0)

  async function load() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { data: member } = await supabase
      .from('team_members')
      .select('role, service_companies(id, name, company_name, owner_name, stripe_connect_status, stripe_account_id, onboarding_dismissed)')
      .eq('user_id', user.id)
      .single()
    const company = member?.service_companies as any
    if (!company?.id) return
    setBusinessId(company.id)

    const [{ data: services }, { data: customers }, { data: paid }, { data: quotes }, { data: repeats }] = await Promise.all([
      supabase.from('services').select('id').eq('business_id', company.id).eq('active', true).limit(1),
      supabase.from('customers').select('id').eq('business_id', company.id).limit(1),
      supabase.from('payments').select('id, payment_status, amount_received').eq('business_id', company.id).in('payment_status', ['charged', 'succeeded', 'paid', 'partial']).limit(1),
      supabase.from('quotes').select('id').eq('business_id', company.id).limit(1),
      supabase.from('visit_series').select('id').eq('business_id', company.id).limit(1),
    ])

    const nextSteps = buildOnboardingSteps({
      company,
      serviceCount: services?.length ?? 0,
      customerCount: customers?.length ?? 0,
      paidCount: paid?.length ?? 0,
      quoteCount: quotes?.length ?? 0,
      repeatCount: repeats?.length ?? 0,
    })
    const progress = onboardingProgress(nextSteps)
    setSteps(nextSteps)
    setQuoteCount(quotes?.length ?? 0)
    setRepeatCount(repeats?.length ?? 0)
    setVisible(shouldShowOnboarding({
      role: member?.role,
      dismissed: Boolean(company.onboarding_dismissed),
      allDone: progress.allDone,
    }))
    setLoading(false)
  }

  useEffect(() => {
    load()
    const timer = setInterval(load, 4000)
    return () => clearInterval(timer)
  }, [])

  async function dismissCelebration() {
    setVisible(false)
    if (businessId) {
      await supabase.from('service_companies').update({ onboarding_dismissed: true }).eq('id', businessId)
    }
  }

  if (loading || !visible) return null

  const progress = onboardingProgress(steps)
  const progressPct = Math.round((progress.doneCount / progress.totalCount) * 100)

  if (progress.allDone) {
    return (
      <div className="sv-card space-y-3">
        <p className="text-sm font-semibold text-[var(--accent)]">You got paid</p>
        <h2 className="sv-title text-[1.4rem]">Setup is done</h2>
        <p>Your first payment is in. You can keep charging from Jobs, or set up the next useful piece.</p>
        <div className="grid gap-2">
          {quoteCount === 0 && <Link href="/dashboard/quotes/new" className="sv-btn sv-btn-secondary w-full">Send a quote</Link>}
          {repeatCount === 0 && <Link href="/dashboard/jobs/schedule?repeat=weekly" className="sv-btn sv-btn-secondary w-full">Set up a repeat visit</Link>}
          <button type="button" className="sv-btn sv-btn-primary w-full" onClick={dismissCelebration}>Done</button>
        </div>
      </div>
    )
  }

  return (
    <div className="sv-card space-y-4">
      <div>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold">Get paid in 4 steps</h2>
          <span className="text-sm font-semibold text-[var(--accent)]">{progress.doneCount}/{progress.totalCount}</span>
        </div>
        <p className="sv-muted text-sm mt-1">Finish these to take your first payment. You can leave and come back anytime.</p>
        <div className="mt-3 h-2 rounded-full bg-[var(--line)] overflow-hidden">
          <div className="h-full rounded-full bg-[var(--accent)] transition-all" style={{ width: `${progressPct}%` }} />
        </div>
      </div>
      <div className="space-y-3">
        {steps.map((step, index) => (
          <div key={step.id} className={`flex flex-wrap items-start gap-3 ${step.done ? 'opacity-70' : ''}`}>
            <span className={`mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-sm font-bold ${step.done ? 'bg-[#e8f5ee] text-[var(--accent)]' : 'bg-[var(--background)]'}`}>
              {step.done ? '✓' : index + 1}
            </span>
            <div className="flex-1 min-w-0">
              <p className={`font-semibold ${step.done ? 'text-[var(--muted)]' : ''}`}>{step.title}</p>
              {!step.done && <p className="sv-muted text-sm mt-0.5">{step.description}</p>}
            </div>
            {!step.done && (
              <Link href={step.href} className="sv-btn sv-btn-secondary text-sm px-3 min-h-10">
                {step.cta}
              </Link>
            )}
          </div>
        ))}
      </div>
      {progress.nextStep && (
        <Link href={progress.nextStep.href} className="sv-btn sv-btn-primary w-full">
          {progress.nextStep.cta}
        </Link>
      )}
    </div>
  )
}
