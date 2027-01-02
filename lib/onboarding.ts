export type OnboardingCompany = {
  name?: string | null
  company_name?: string | null
  owner_name?: string | null
  stripe_account_id?: string | null
  stripe_connect_status?: string | null
  onboarding_dismissed?: boolean | null
}

export type OnboardingSnapshot = {
  company: OnboardingCompany
  serviceCount: number
  customerCount: number
  paidCount: number
  quoteCount?: number
  repeatCount?: number
}

export type OnboardingStepId = 'profile' | 'payouts' | 'customer' | 'payment'

export type OnboardingStep = {
  id: OnboardingStepId
  title: string
  description: string
  href: string
  cta: string
  done: boolean
}

export function businessProfileDone(snapshot: OnboardingSnapshot) {
  const name = String(snapshot.company.company_name || snapshot.company.name || '').trim()
  return Boolean(name) && snapshot.serviceCount > 0
}

export function payoutsDone(company: OnboardingCompany) {
  return Boolean(company.stripe_account_id) && String(company.stripe_connect_status || '') === 'active'
}

export function firstCustomerDone(snapshot: OnboardingSnapshot) {
  return snapshot.customerCount > 0
}

export function firstPaymentDone(snapshot: OnboardingSnapshot) {
  return snapshot.paidCount > 0
}

export function buildOnboardingSteps(snapshot: OnboardingSnapshot): OnboardingStep[] {
  const profileDone = businessProfileDone(snapshot)
  const payoutsReady = payoutsDone(snapshot.company)
  const payoutsStarted = Boolean(snapshot.company.stripe_account_id)
  const customerDone = firstCustomerDone(snapshot)
  const paymentDone = firstPaymentDone(snapshot)

  return [
    {
      id: 'profile',
      title: 'Confirm your business',
      description: profileDone
        ? 'Your business name and services are saved.'
        : snapshot.serviceCount > 0
          ? 'Add your business name so customers know who the receipt is from.'
          : 'Add at least one service and price so you can charge.',
      href: snapshot.serviceCount > 0 ? '/dashboard/settings/business' : '/dashboard/settings/services',
      cta: snapshot.serviceCount > 0 ? 'Check business' : 'Add a service',
      done: profileDone,
    },
    {
      id: 'payouts',
      title: 'Connect payouts',
      description: payoutsReady
        ? 'Your bank is connected.'
        : payoutsStarted
          ? 'Finish Stripe setup so charges can reach your bank.'
          : 'Connect your bank so you can get paid. Stripe handles this securely.',
      href: '/dashboard/settings/stripe-connect?first=1',
      cta: payoutsStarted ? 'Finish payouts' : 'Connect payouts',
      done: payoutsReady,
    },
    {
      id: 'customer',
      title: 'Add a customer',
      description: 'Add their email. Servaia emails them a link to save their card.',
      href: '/dashboard/customers/new?first=1',
      cta: 'Add customer',
      done: customerDone,
    },
    {
      id: 'payment',
      title: 'Take your first payment',
      description: customerDone
        ? 'When the card is saved, mark the job done to charge. You can also show a card code in person.'
        : 'After you add a customer, mark a job done to collect payment.',
      href: '/dashboard/jobs/new',
      cta: 'Charge a job',
      done: paymentDone,
    },
  ]
}

export function onboardingProgress(steps: OnboardingStep[]) {
  const doneCount = steps.filter((step) => step.done).length
  return {
    doneCount,
    totalCount: steps.length,
    allDone: doneCount === steps.length,
    nextStep: steps.find((step) => !step.done) || null,
  }
}

export function shouldShowOnboarding(params: {
  role?: string | null
  dismissed?: boolean | null
  allDone: boolean
}) {
  if (params.role === 'tech') return false
  if (params.allDone) return !params.dismissed
  return true
}

export function onboardingTipForPath(pathname: string, nextStep: OnboardingStep | null) {
  if (!nextStep) return null
  if (pathname.startsWith('/dashboard/settings/stripe-connect') && nextStep.id === 'payouts') {
    return {
      title: 'Next: connect payouts',
      body: 'Connect your bank so card payments can reach you. After Stripe, come back here and add your first customer.',
    }
  }
  if (pathname.startsWith('/dashboard/customers/new') && nextStep.id === 'customer') {
    return {
      title: 'Next: add a customer',
      body: 'Enter their email. Servaia emails them a secure link to save their card. You can still show a card code if they are with you.',
    }
  }
  if ((pathname.startsWith('/dashboard/jobs/new') || pathname.startsWith('/dashboard/jobs')) && nextStep.id === 'payment') {
    return {
      title: 'Next: take your first payment',
      body: 'When the customer has saved a card, mark the job done to charge it. If they are with you and have not saved a card yet, show the card code.',
    }
  }
  if (pathname === '/dashboard' && nextStep) {
    return {
      title: `Next: ${nextStep.title.toLowerCase()}`,
      body: nextStep.description,
    }
  }
  return null
}
