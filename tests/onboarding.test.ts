import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import {
  buildOnboardingSteps,
  businessProfileDone,
  firstPaymentDone,
  onboardingProgress,
  payoutsDone,
  shouldShowOnboarding,
} from '../lib/onboarding'
import {
  cardLinkEmailHtml,
  cardLinkEmailSubject,
} from '../lib/card-link-email'
import {
  customerCardLabel,
  customerContactHint,
  missingCustomerEmailMessage,
  shouldAutoEmailCardLink,
  validateCustomerContact,
} from '../lib/customer-contact'

describe('onboarding milestones', () => {
  const company = {
    name: 'Maple Clean',
    company_name: 'Maple Clean',
    stripe_account_id: null,
    stripe_connect_status: 'pending',
  }

  it('detects each step from real business data', () => {
    expect(businessProfileDone({ company, serviceCount: 2, customerCount: 0, paidCount: 0 })).toBe(true)
    expect(payoutsDone(company)).toBe(false)
    expect(payoutsDone({ ...company, stripe_account_id: 'acct_1', stripe_connect_status: 'active' })).toBe(true)
    expect(firstPaymentDone({ company, serviceCount: 1, customerCount: 1, paidCount: 1 })).toBe(true)
  })

  it('keeps the checklist sticky until the first payment, then allows a celebration dismiss', () => {
    const steps = buildOnboardingSteps({
      company: { ...company, stripe_account_id: 'acct_1', stripe_connect_status: 'active' },
      serviceCount: 1,
      customerCount: 1,
      paidCount: 0,
    })
    const progress = onboardingProgress(steps)
    expect(progress.nextStep?.id).toBe('payment')
    expect(shouldShowOnboarding({ role: 'owner', dismissed: true, allDone: false })).toBe(true)
    expect(shouldShowOnboarding({ role: 'owner', dismissed: true, allDone: true })).toBe(false)
    expect(shouldShowOnboarding({ role: 'tech', dismissed: false, allDone: false })).toBe(false)
  })

  it('tells the owner that adding a customer emails the card link', () => {
    const steps = buildOnboardingSteps({ company, serviceCount: 1, customerCount: 0, paidCount: 0 })
    expect(steps.find((step) => step.id === 'customer')?.description).toContain('emails them a link to save their card')
  })

  it('keeps a single next action on the checklist', () => {
    const source = readFileSync('components/OnboardingChecklist.tsx', 'utf8')
    expect(source).toContain('progress.nextStep.cta')
    expect(source).not.toContain('sv-btn-secondary text-sm px-3 min-h-10')
  })
})

describe('customer contact rules', () => {
  it('requires email while SMS is off and allows phone or email when SMS is on', () => {
    expect(validateCustomerContact({ phone: '555-0100' }, false).ok).toBe(false)
    expect(validateCustomerContact({ email: 'pat@example.com' }, false)).toMatchObject({ ok: true, email: 'pat@example.com' })
    expect(validateCustomerContact({ phone: '555-0100' }, true).ok).toBe(true)
    expect(validateCustomerContact({}, true).ok).toBe(false)
    expect(customerContactHint(false)).toContain('Email is how your customer gets receipts')
  })

  it('labels card status and flags a missing email without throwing', () => {
    expect(customerCardLabel({ card_status: 'pending', card_link_sent_at: '2027-01-02' })).toBe('Link sent')
    expect(customerCardLabel({ card_status: 'active' })).toBe('Card saved')
    expect(shouldAutoEmailCardLink({ email: 'pat@example.com', payment_method: 'card' })).toBe(true)
    expect(shouldAutoEmailCardLink({ email: 'pat@example.com', payment_method: 'cash_check' })).toBe(false)
    expect(missingCustomerEmailMessage('receipt')).toContain('no email')
  })
})

describe('save-card email copy', () => {
  it('uses the approval subject and tells the customer they are not charged yet', () => {
    expect(cardLinkEmailSubject('Maple Clean')).toBe('Save your card for Maple Clean')
    const html = cardLinkEmailHtml({
      customerName: 'Jordan',
      businessName: 'Maple Clean',
      cardLink: 'https://app.servaiapay.com/authorize/abc',
    })
    expect(html).toContain('Save card securely')
    expect(html).toContain('You are not charged when you save the card')
    expect(html).toContain('This link expires in 72 hours')
  })
})
