import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'

describe('approved pricing and payout copy', () => {
  it('uses the approved terms sections exactly', () => {
    const terms = readFileSync('app/terms/page.tsx', 'utf8')
    expect(terms).toContain('Servaia has a Free plan and a paid plan, Servaia Pro. The Free plan is $0 per month and includes up to 10 customers. Servaia Pro is $99 per month, billed monthly until you cancel, and includes unlimited customers and additional features.')
    expect(terms).toContain("On either plan, each card payment you collect has a fee of 3.5% + $0.30. On Pro, each bank (ACH) payment has a fee of 1% + $0.50. Fees come out of your payout and are not added to your customer's total. If a job is paid in more than one charge, such as a deposit and a final balance, the fee applies to each charge.")
    expect(terms).toContain("There is no long-term contract and no cancellation fee. If you cancel Pro, it stays active until the end of the month you've paid for, and then your account moves to the Free plan. You keep the customers you already have, but you can't add more while you're over the Free plan's limit.")
    expect(terms).toContain("All card and bank payments are processed through Stripe, a certified PCI Level 1 provider. Full card and bank account numbers are never stored on Servaia's servers.")
    expect(terms).not.toContain('Servaia has no monthly fee')
  })

  it('uses the approved welcome email and SMS copy exactly', () => {
    const welcome = readFileSync('app/api/onboarding/welcome/route.ts', 'utf8')
    expect(welcome).toContain('No billing night. No chasing checks.')
    expect(welcome).toContain("Welcome to Servaia! Your account for <strong>${company || 'your business'}</strong> is live. You're on the Free plan, which is $0 a month for up to 10 customers.")
    expect(welcome).not.toContain('3.5%')
    expect(welcome).not.toContain('1% + $0.50')
    expect(welcome).toContain('Crew taps "Charge" — customer\'s card is charged automatically. Money usually reaches your bank about 2 business days after the charge. Your first payout can take longer.')
    expect(welcome).toContain('When your crew marks the job done. If you send a quote with a deposit, the deposit is charged when the customer approves it, and the rest is charged when the job is done.')
    expect(welcome).toContain('Usually about 2 business days after the charge. Your first payout can take longer.')
    expect(welcome).toContain('The Free plan is $0 a month for up to 10 customers. Servaia Pro is $99 a month and adds unlimited customers, recurring billing, batch invoicing, failed-payment retries, Google review requests and bank payments.')
    expect(welcome).toContain('Hey ${firstName}, welcome to Servaia! Your account is live on the Free plan. First step, connect your Stripe account: https://app.servaiapay.com/dashboard/settings/stripe-connect')
    expect(welcome).not.toContain('No monthly fee')
    expect(welcome).not.toContain('as soon as next day')
    expect(welcome).not.toContain('Takes 5 minutes')
    expect(welcome).toContain('Takes a few minutes')
  })

  it('uses the approved get-started copy and one Day 0 prospect text', () => {
    const started = readFileSync('app/get-started/GetStartedForm.tsx', 'utf8')
    expect(started).toContain('Your customer saves a card once. Your crew taps Job Done. The card is charged.')
    expect(started).toContain('Free: $0/month for up to 10 customers')
    expect(started).toContain('Pro is $99 a month for unlimited customers. Card charges are 3.5% + 30¢ on both plans.')
    expect(started).toContain('No billing night, no chasing checks')
    expect(started).toContain('Quotes your customers approve online')
    expect(started).toContain('Scheduling, job tracking and job photos')
    expect(started).toContain('Money usually reaches your bank about 2 business days after the charge')
    expect(started).not.toContain('Unlimited team members')
    expect(started).not.toContain('Takes 5 minutes')

    const prospects = readFileSync('app/api/admin/prospects/route.ts', 'utf8')
    expect(prospects).toContain("Hi [firstName], it's Rick from Servaia. When you finish a job, do you collect payment on the spot or send an invoice later? Reply STOP to opt out.")
    expect(prospects).toContain('canSendAutomatedSms')
    expect(prospects).toContain('prospectSmsEnabled')
    expect(prospects).not.toContain('DAY0_MESSAGES')
  })
})
