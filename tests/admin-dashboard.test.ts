import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { isAdminEmail } from '../lib/admin'
import {
  buildAttentionItems,
  buildBusinessListRow,
  buildOverviewMetrics,
  deleteBlockers,
  billingStatusLabel,
  matchesBusinessFilters,
  namesMatchForDelete,
  paymentMethodLabel,
  paymentStatusLabel,
  payoutSetupStatus,
  type AdminCompany,
  type AdminPayment,
  type AdminQuoteDeposit,
  type AdminTeamMember,
} from '../lib/admin-metrics'
import { calculateApplicationFeeCents, calculateCardCharge, dollarsToCents } from '../lib/fees'

const now = new Date('2026-12-29T15:00:00.000Z')

const freeCompany: AdminCompany = {
  id: 'biz-free',
  company_name: 'Maple Lawn',
  owner_name: 'Pat Owner',
  owner_email: 'pat@example.com',
  owner_phone: '555-0100',
  created_at: '2026-12-01T00:00:00.000Z',
  plan: 'free',
  subscription_status: 'active',
  stripe_account_id: null,
  stripe_connect_status: 'pending',
}

const payingPro: AdminCompany = {
  id: 'biz-pro',
  company_name: 'River HVAC',
  owner_email: 'pro@example.com',
  created_at: '2026-11-01T00:00:00.000Z',
  plan: 'pro',
  subscription_status: 'active',
  stripe_subscription_id: 'sub_123',
  stripe_account_id: 'acct_123',
  stripe_connect_status: 'active',
}

const pastDuePro: AdminCompany = {
  ...payingPro,
  id: 'biz-past-due',
  company_name: 'Past Due Plumbing',
  subscription_status: 'past_due',
  stripe_subscription_id: 'sub_past',
}

const manualGrant: AdminCompany = {
  ...payingPro,
  id: 'biz-manual',
  company_name: 'Manual Grant Co',
  stripe_subscription_id: null,
}

describe('admin overview metrics', () => {
  const payments: AdminPayment[] = [
    {
      id: 'p1',
      business_id: 'biz-pro',
      amount: 100,
      payment_status: 'charged',
      payment_method_type: 'card',
      completed_at: '2026-12-10T00:00:00.000Z',
    },
    {
      id: 'p2',
      business_id: 'biz-pro',
      amount: 50,
      payment_status: 'failed',
      payment_method_type: 'card',
      completed_at: '2026-12-11T00:00:00.000Z',
    },
    {
      id: 'p3',
      business_id: 'biz-pro',
      amount: 80,
      payment_status: 'refunded',
      payment_method_type: 'card',
      completed_at: '2026-12-12T00:00:00.000Z',
    },
    {
      id: 'p4',
      business_id: 'biz-pro',
      amount: 40,
      payment_status: 'pending',
      created_at: '2026-12-13T00:00:00.000Z',
    },
    {
      id: 'p5',
      business_id: 'biz-pro',
      amount: 200,
      payment_status: 'succeeded',
      payment_method_type: 'card',
      completed_at: '2026-11-20T00:00:00.000Z',
    },
    {
      id: 'p6',
      business_id: 'biz-pro',
      amount: 25,
      payment_status: 'disputed',
      payment_method_type: 'card',
      completed_at: '2026-12-14T00:00:00.000Z',
    },
  ]

  const deposits: AdminQuoteDeposit[] = [
    {
      id: 'q1',
      business_id: 'biz-pro',
      deposit_cents: 3000,
      deposit_status: 'paid',
      deposit_paid_at: '2026-12-09T00:00:00.000Z',
      deposit_payment_intent_id: 'pi_deposit',
    },
  ]

  it('counts only successful payments and leaves refunds, failures, and disputes out of volume', () => {
    const overview = buildOverviewMetrics({
      companies: [freeCompany, payingPro, pastDuePro, manualGrant],
      payments,
      deposits,
      now,
    })

    expect(overview.volumeThisMonthCents).toBe(dollarsToCents(100) + 3000)
    expect(overview.volumeAllTimeCents).toBe(dollarsToCents(100) + dollarsToCents(200) + 3000)
    expect(overview.refundsThisMonthCount).toBe(1)
  })

  it('counts MRR only for real paid Pro subscriptions', () => {
    const overview = buildOverviewMetrics({
      companies: [freeCompany, payingPro, pastDuePro, manualGrant],
      payments: [],
      deposits: [],
      now,
    })

    expect(overview.totalBusinesses).toBe(4)
    expect(overview.proCount).toBe(3)
    expect(overview.freeCount).toBe(1)
    expect(overview.payingProCount).toBe(1)
    expect(overview.mrrCents).toBe(9900)
  })

  it('estimates fees from lib/fees.ts when payments do not store fee amounts', () => {
    const overview = buildOverviewMetrics({
      companies: [payingPro],
      payments: [payments[0]],
      deposits: [],
      now,
    })
    const charge = calculateCardCharge({ jobAmountCents: 10000, surchargeEnabled: false })
    expect(overview.feesCollectedThisMonthCents).toBe(charge.applicationFeeCents)
    expect(overview.feesAfterStripeThisMonthCents).toBe(charge.estimatedPlatformNetCents)
    expect(overview.feeSourceThisMonth).toBe('estimate')
  })

  it('uses stored fee data when a payment has it', () => {
    const overview = buildOverviewMetrics({
      companies: [payingPro],
      payments: [
        {
          ...payments[0],
          application_fee_cents: 111,
          stripe_fee_cents: 50,
        },
      ],
      deposits: [],
      now,
    })
    expect(overview.feesCollectedThisMonthCents).toBe(111)
    expect(overview.feesAfterStripeThisMonthCents).toBe(61)
    expect(overview.feeSourceThisMonth).toBe('stored')
    expect(calculateApplicationFeeCents(10000)).not.toBe(111)
  })
})

describe('admin business filters and attention', () => {
  const members: AdminTeamMember[] = [
    { business_id: 'biz-pro', user_id: 'user-pro', role: 'owner', active: true },
  ]

  it('shows Free customer counts as x/10 and filters by plan and setup', () => {
    const freeRow = buildBusinessListRow({
      company: freeCompany,
      customerCount: 9,
      payments: [],
      deposits: [],
      now,
    })
    const proRow = buildBusinessListRow({
      company: payingPro,
      customerCount: 18,
      payments: [
        {
          id: 'p1',
          business_id: 'biz-pro',
          amount: 100,
          payment_status: 'charged',
          completed_at: '2026-12-10T00:00:00.000Z',
        },
      ],
      deposits: [],
      now,
    })

    expect(freeRow.customerLabel).toBe('9/10')
    expect(proRow.customerLabel).toBe('18')
    expect(payoutSetupStatus(freeCompany)).toBe('not_connected')
    expect(matchesBusinessFilters(freeRow, { plan: 'free', setup: 'not_connected' })).toBe(true)
    expect(matchesBusinessFilters(freeRow, { plan: 'pro' })).toBe(false)
    expect(matchesBusinessFilters(proRow, { search: 'river' })).toBe(true)
    expect(matchesBusinessFilters(proRow, { search: 'nobody' })).toBe(false)
    expect(matchesBusinessFilters(proRow, { setup: 'ready' })).toBe(true)
    expect(paymentStatusLabel('charged')).toBe('Paid')
    expect(paymentMethodLabel('us_bank_account')).toBe('Bank account')
    expect(billingStatusLabel(freeCompany)).toBe('Not subscribed to Pro')
    expect(billingStatusLabel(payingPro)).toBe('Paid')
  })

  it('explains each needs-attention case in plain words', () => {
    const items = buildAttentionItems({
      companies: [
        freeCompany,
        {
          ...payingPro,
          id: 'biz-no-charge',
          company_name: 'Ready No Charge',
        },
        {
          ...freeCompany,
          id: 'biz-cap',
          company_name: 'Cap Co',
          stripe_account_id: 'acct_cap',
          stripe_connect_status: 'active',
        },
        pastDuePro,
        {
          ...freeCompany,
          id: 'biz-orphan',
          company_name: 'Orphan Co',
        },
      ],
      customerCounts: {
        'biz-free': 2,
        'biz-no-charge': 1,
        'biz-cap': 10,
        'biz-past-due': 4,
        'biz-orphan': 0,
      },
      payments: [
        {
          id: 'fail',
          business_id: 'biz-cap',
          amount: 20,
          payment_status: 'failed',
        },
        {
          id: 'disp',
          business_id: 'biz-past-due',
          amount: 20,
          payment_status: 'disputed',
        },
        {
          id: 'ok',
          business_id: 'biz-cap',
          amount: 20,
          payment_status: 'charged',
          completed_at: '2026-12-02T00:00:00.000Z',
        },
      ],
      deposits: [],
      members: [
        ...members,
        { business_id: 'biz-free', user_id: 'u1', role: 'owner', active: true },
        { business_id: 'biz-no-charge', user_id: 'u2', role: 'owner', active: true },
        { business_id: 'biz-cap', user_id: 'u3', role: 'owner', active: true },
        { business_id: 'biz-past-due', user_id: 'u4', role: 'owner', active: true },
      ],
      now,
    })

    const messages = items.map((item) => item.message).join('\n')
    expect(messages).toMatch(/signed up but has not connected Stripe payouts/)
    expect(messages).toMatch(/connected payouts but has not taken a first successful payment/)
    expect(messages).toMatch(/already has 10 customers/)
    expect(messages).toMatch(/failed payment/)
    expect(messages).toMatch(/open card dispute/)
    expect(messages).toMatch(/past due/)
    expect(messages).toMatch(/no linked owner login/)
  })
})

describe('admin delete protection', () => {
  it('requires the typed business name to match', () => {
    expect(namesMatchForDelete('Maple Lawn', 'Maple Lawn')).toBe(true)
    expect(namesMatchForDelete(' maple lawn ', 'Maple Lawn')).toBe(false)
    expect(namesMatchForDelete('', 'Maple Lawn')).toBe(false)
  })

  it('blocks deletion when there are real payments, Pro billing, or a Stripe account', () => {
    expect(
      deleteBlockers({
        company: freeCompany,
        payments: [{ id: 'p1', amount: 10, payment_status: 'charged' }],
        deposits: [],
      }),
    ).toEqual(['This business has real payment history, so it cannot be deleted.'])

    expect(
      deleteBlockers({
        company: payingPro,
        payments: [],
        deposits: [],
      }).length,
    ).toBeGreaterThan(0)

    expect(
      deleteBlockers({
        company: { ...freeCompany, stripe_account_id: 'acct_123', stripe_connect_status: 'pending' },
        payments: [],
        deposits: [],
      }),
    ).toContain('This business has a connected Stripe account, so it cannot be deleted.')

    expect(
      deleteBlockers({
        company: freeCompany,
        payments: [{ id: 'p2', amount: 10, payment_status: 'failed' }],
        deposits: [],
      }),
    ).toEqual([])
  })
})

describe('admin access stays restricted', () => {
  it('denies access unless the email is on the admin allow list', () => {
    const original = process.env.ADMIN_EMAILS
    process.env.ADMIN_EMAILS = 'rick@example.com'
    expect(isAdminEmail('rick@example.com')).toBe(true)
    expect(isAdminEmail('owner@example.com')).toBe(false)
    expect(isAdminEmail(null)).toBe(false)
    if (original === undefined) delete process.env.ADMIN_EMAILS
    else process.env.ADMIN_EMAILS = original
  })

  it('checks admin access on the owner pages and company API', () => {
    const page = readFileSync('app/admin/page.tsx', 'utf8')
    const detail = readFileSync('app/admin/company/[id]/page.tsx', 'utf8')
    const route = readFileSync('app/api/admin/company/route.ts', 'utf8')
    const panel = readFileSync('app/admin/AdminPanel.tsx', 'utf8')

    expect(page).toContain('isAdminEmail')
    expect(detail).toContain('isAdminEmail')
    expect(route).toContain('requireAdmin')
    expect(route).not.toContain("action === 'extendTrial'")
    expect(route).not.toContain("action === 'activateSubscription'")
    expect(panel).not.toContain('Extend trial')
    expect(panel).not.toContain('Mark active')
    expect(route).toContain('confirmName')
    expect(route).toContain('namesMatchForDelete')
  })
})
