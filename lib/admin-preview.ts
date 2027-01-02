import type { AdminBusinessDetail, AdminDashboardData } from '@/lib/admin-data'
import {
  buildAttributionReportRow,
  summarizeAttribution,
  type AttributionCompany,
} from '@/lib/attribution-report'
import {
  buildAttentionItems,
  buildBusinessListRow,
  buildOverviewMetrics,
  deleteBlockers,
  type AdminCompany,
  type AdminPayment,
  type AdminQuoteDeposit,
  type AdminTeamMember,
} from '@/lib/admin-metrics'

export function adminFakeDataEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.ADMIN_FAKE_DATA === '1'
}

const NOW = new Date('2026-12-29T15:00:00.000Z')

const companies: AdminCompany[] = [
  {
    id: 'fake-maple',
    company_name: 'FAKE Maple Street Lawn',
    name: 'FAKE Maple Street Lawn',
    owner_name: 'Pat Fakeowner',
    owner_email: 'pat.fake@example.test',
    owner_phone: '555-0101',
    created_at: '2026-12-02T12:00:00.000Z',
    plan: 'free',
    subscription_status: 'active',
    stripe_account_id: null,
    stripe_connect_status: 'pending',
  },
  {
    id: 'fake-river',
    company_name: 'FAKE River City HVAC',
    name: 'FAKE River City HVAC',
    owner_name: 'Jordan Sample',
    owner_email: 'jordan.fake@example.test',
    owner_phone: '555-0102',
    created_at: '2026-11-18T12:00:00.000Z',
    plan: 'pro',
    subscription_status: 'active',
    stripe_subscription_id: 'sub_fake_river',
    stripe_account_id: 'acct_fake_river',
    stripe_connect_status: 'active',
    pro_current_period_end: '2027-01-18T12:00:00.000Z',
  },
  {
    id: 'fake-oak',
    company_name: 'FAKE Oak and Iron Plumbing',
    name: 'FAKE Oak and Iron Plumbing',
    owner_name: 'Sam Placeholder',
    owner_email: 'sam.fake@example.test',
    owner_phone: '555-0103',
    created_at: '2026-12-10T12:00:00.000Z',
    plan: 'free',
    subscription_status: 'active',
    stripe_subscription_id: null,
    stripe_account_id: 'acct_fake_oak',
    stripe_connect_status: 'active',
  },
  {
    id: 'fake-pine',
    company_name: 'FAKE Pine Street Cleaning',
    name: 'FAKE Pine Street Cleaning',
    owner_name: 'Riley Demo',
    owner_email: 'riley.fake@example.test',
    owner_phone: '555-0104',
    created_at: '2026-10-04T12:00:00.000Z',
    plan: 'free',
    subscription_status: 'active',
    stripe_account_id: 'acct_fake_pine',
    stripe_connect_status: 'restricted',
  },
  {
    id: 'fake-lakeside',
    company_name: 'FAKE Lakeside Pest',
    name: 'FAKE Lakeside Pest',
    owner_name: 'Casey Example',
    owner_email: 'casey.fake@example.test',
    owner_phone: '555-0105',
    created_at: '2026-09-21T12:00:00.000Z',
    plan: 'pro',
    subscription_status: 'past_due',
    stripe_subscription_id: 'sub_fake_lakeside',
    stripe_account_id: 'acct_fake_lakeside',
    stripe_connect_status: 'active',
    pro_current_period_end: '2027-01-04T12:00:00.000Z',
  },
  {
    id: 'fake-orphan',
    company_name: 'FAKE Unlinked Electric',
    name: 'FAKE Unlinked Electric',
    owner_name: 'No Login',
    owner_email: 'nologin.fake@example.test',
    owner_phone: '555-0106',
    created_at: '2026-12-20T12:00:00.000Z',
    plan: 'free',
    subscription_status: 'active',
    stripe_account_id: null,
    stripe_connect_status: 'pending',
  },
]

const payments: Array<AdminPayment & { job_status?: string | null; customers?: { full_name?: string | null } }> = [
  {
    id: 'pay-river-1',
    business_id: 'fake-river',
    amount: 240,
    payment_status: 'charged',
    payment_method_type: 'card',
    completed_at: '2026-12-12T16:00:00.000Z',
    created_at: '2026-12-12T16:00:00.000Z',
    stripe_charge_id: 'pi_fake_river_1',
    job_status: 'completed',
    customers: { full_name: 'FAKE Customer Ada' },
  },
  {
    id: 'pay-river-2',
    business_id: 'fake-river',
    amount: 180,
    payment_status: 'charged',
    payment_method_type: 'us_bank_account',
    completed_at: '2026-12-22T16:00:00.000Z',
    created_at: '2026-12-22T16:00:00.000Z',
    stripe_charge_id: 'pi_fake_river_2',
    job_status: 'completed',
    customers: { full_name: 'FAKE Customer Ben' },
  },
  {
    id: 'pay-river-refund',
    business_id: 'fake-river',
    amount: 90,
    payment_status: 'refunded',
    payment_method_type: 'card',
    completed_at: '2026-12-08T16:00:00.000Z',
    created_at: '2026-12-08T16:00:00.000Z',
    stripe_charge_id: 'pi_fake_river_refund',
    job_status: 'completed',
    customers: { full_name: 'FAKE Customer Cara' },
  },
  {
    id: 'pay-river-old',
    business_id: 'fake-river',
    amount: 500,
    payment_status: 'succeeded',
    payment_method_type: 'card',
    completed_at: '2026-11-19T16:00:00.000Z',
    created_at: '2026-11-19T16:00:00.000Z',
    stripe_charge_id: 'pi_fake_river_old',
    job_status: 'completed',
    customers: { full_name: 'FAKE Customer Drew' },
  },
  {
    id: 'pay-oak-fail',
    business_id: 'fake-oak',
    amount: 125,
    payment_status: 'failed',
    payment_method_type: 'card',
    completed_at: '2026-12-18T16:00:00.000Z',
    created_at: '2026-12-18T16:00:00.000Z',
    stripe_charge_id: 'pi_fake_oak_fail',
    job_status: 'completed',
    customers: { full_name: 'FAKE Customer Eden' },
  },
  {
    id: 'pay-oak-pending',
    business_id: 'fake-oak',
    amount: 0,
    payment_status: 'pending',
    payment_method_type: 'card',
    created_at: '2026-12-21T16:00:00.000Z',
    job_status: 'scheduled',
    customers: { full_name: 'FAKE Customer Eden' },
  },
  {
    id: 'pay-pine-dispute',
    business_id: 'fake-pine',
    amount: 75,
    payment_status: 'disputed',
    payment_method_type: 'card',
    completed_at: '2026-12-05T16:00:00.000Z',
    created_at: '2026-12-05T16:00:00.000Z',
    stripe_charge_id: 'pi_fake_pine_dispute',
    job_status: 'completed',
    customers: { full_name: 'FAKE Customer Fran' },
  },
  {
    id: 'pay-lakeside-1',
    business_id: 'fake-lakeside',
    amount: 310,
    payment_status: 'charged',
    payment_method_type: 'card',
    completed_at: '2026-12-14T16:00:00.000Z',
    created_at: '2026-12-14T16:00:00.000Z',
    stripe_charge_id: 'pi_fake_lake_1',
    job_status: 'completed',
    customers: { full_name: 'FAKE Customer Glen' },
  },
  {
    id: 'pay-failed-noise',
    business_id: 'fake-maple',
    amount: 40,
    payment_status: 'failed',
    payment_method_type: 'card',
    created_at: '2026-12-03T16:00:00.000Z',
    job_status: 'completed',
    customers: { full_name: 'FAKE Customer Harper' },
  },
]

const deposits: AdminQuoteDeposit[] = [
  {
    id: 'quote-river-deposit',
    business_id: 'fake-river',
    deposit_cents: 5000,
    deposit_status: 'paid',
    deposit_paid_at: '2026-12-11T16:00:00.000Z',
    deposit_payment_intent_id: 'pi_fake_river_deposit',
  },
]

const members: AdminTeamMember[] = [
  { business_id: 'fake-maple', user_id: 'user-maple', role: 'owner', active: true, email: 'pat.fake@example.test', full_name: 'Pat Fakeowner' },
  { business_id: 'fake-river', user_id: 'user-river', role: 'owner', active: true, email: 'jordan.fake@example.test', full_name: 'Jordan Sample' },
  { business_id: 'fake-river', user_id: 'user-river-tech', role: 'tech', active: true, email: 'tech.fake@example.test', full_name: 'FAKE Tech' },
  { business_id: 'fake-oak', user_id: 'user-oak', role: 'owner', active: true, email: 'sam.fake@example.test', full_name: 'Sam Placeholder' },
  { business_id: 'fake-pine', user_id: 'user-pine', role: 'owner', active: true, email: 'riley.fake@example.test', full_name: 'Riley Demo' },
  { business_id: 'fake-lakeside', user_id: 'user-lake', role: 'owner', active: true, email: 'casey.fake@example.test', full_name: 'Casey Example' },
]

const customerCounts: Record<string, number> = {
  'fake-maple': 2,
  'fake-river': 18,
  'fake-oak': 9,
  'fake-pine': 10,
  'fake-lakeside': 6,
  'fake-orphan': 0,
}

export function loadFakeAdminDashboard(): AdminDashboardData {
  const businesses = companies.map((company) =>
    buildBusinessListRow({
      company,
      customerCount: customerCounts[company.id] || 0,
      payments,
      deposits,
      now: NOW,
    }),
  )

  return {
    overview: buildOverviewMetrics({ companies, payments, deposits, now: NOW }),
    businesses,
    attention: buildAttentionItems({
      companies,
      customerCounts,
      payments,
      deposits,
      members,
      now: NOW,
    }),
    smsUsage: [{ businessName: 'FAKE Maple Street Lawn', month: '2026-12', smsCount: 4, emailFallbackCount: 1 }],
    referrals: [
      { id: 'ref-1', referrerName: 'FAKE Maple Street Lawn', referredName: 'FAKE River Clean', status: 'rewarded', rewardAppliedAt: '2026-12-20T16:00:00.000Z' },
      { id: 'ref-2', referrerName: 'FAKE Maple Street Lawn', referredName: 'FAKE Oak Wash', status: 'pending', rewardAppliedAt: null },
    ],
  }
}

export function loadFakeAdminBusinessDetail(businessId: string): AdminBusinessDetail | null {
  const company = companies.find((row) => row.id === businessId)
  if (!company) return null
  const companyPayments = payments.filter((payment) => payment.business_id === businessId)
  const companyDeposits = deposits.filter((deposit) => deposit.business_id === businessId)
  const companyMembers = members.filter((member) => member.business_id === businessId)
  const lastCharge = companyPayments.some((payment) => payment.payment_status === 'charged' || payment.payment_status === 'succeeded')

  return {
    company: {
      ...company,
      planLabel: company.plan === 'pro' ? 'pro' : 'free',
    },
    setupSteps: [
      { id: 'payouts', label: 'Connect Stripe payouts', done: company.stripe_connect_status === 'active' },
      { id: 'customer', label: 'Add a customer', done: (customerCounts[businessId] || 0) > 0 },
      { id: 'card', label: 'Save a customer card or bank account', done: lastCharge },
      { id: 'services', label: 'Add services and prices', done: businessId !== 'fake-maple' && businessId !== 'fake-orphan' },
      { id: 'job', label: 'Create a job', done: companyPayments.length > 0 },
      { id: 'complete', label: 'Complete a job', done: companyPayments.some((payment) => payment.job_status === 'completed') },
      { id: 'team', label: 'Invite a team member', done: companyMembers.length > 1 },
    ],
    quotesByStatus: [
      { status: 'draft', count: businessId === 'fake-river' ? 1 : 0 },
      { status: 'sent', count: businessId === 'fake-oak' ? 1 : 0 },
      { status: 'approved', count: businessId === 'fake-river' ? 2 : 0 },
      { status: 'declined', count: 0 },
      { status: 'expired', count: businessId === 'fake-pine' ? 1 : 0 },
    ],
    jobs: companyPayments.map((payment) => ({
      id: payment.id,
      customerName: payment.customers?.full_name || 'Unknown customer',
      amount: Number(payment.amount || 0),
      jobStatus: payment.job_status || null,
      paymentStatus: payment.payment_status || null,
      when: payment.completed_at || payment.created_at || null,
    })),
    payments: companyPayments
      .filter((payment) => payment.payment_status !== 'pending')
      .map((payment) => ({
        id: payment.id,
        customerName: payment.customers?.full_name || 'Unknown customer',
        amount: Number(payment.amount || 0),
        status: payment.payment_status || 'unknown',
        method: payment.payment_method_type || null,
        when: payment.completed_at || payment.created_at || null,
      })),
    refunds: companyPayments
      .filter((payment) => payment.payment_status === 'refunded')
      .map((payment) => ({
        id: payment.id,
        label: `${payment.customers?.full_name || 'Customer'} payment refunded`,
        amountCents: Math.round(Number(payment.amount || 0) * 100),
        when: payment.completed_at || payment.created_at || null,
      })),
    team: companyMembers.map((member, index) => ({
      id: `${businessId}-member-${index}`,
      name: member.full_name || 'Unnamed',
      email: member.email || null,
      role: member.role || 'tech',
      active: member.active !== false,
    })),
    customerCount: customerCounts[businessId] || 0,
    deleteBlockers: deleteBlockers({
      company,
      payments: companyPayments,
      deposits: companyDeposits,
      now: NOW,
    }),
  }
}

const attributionById: Record<string, Partial<AttributionCompany>> = {
  'fake-maple': {
    signup_utm_source: 'meta',
    signup_utm_medium: 'paid_social',
    signup_utm_campaign: 'spring_test',
    signup_utm_content: 'video_a',
    signup_fbclid: 'fb.fake.maple',
  },
  'fake-river': {
    signup_utm_source: 'meta',
    signup_utm_medium: 'paid_social',
    signup_utm_campaign: 'spring_test',
    signup_utm_content: 'video_b',
    signup_fbclid: 'fb.fake.river',
  },
  'fake-oak': {
    signup_utm_source: 'google',
    signup_utm_medium: 'cpc',
    signup_utm_campaign: 'brand',
    signup_gclid: 'g.fake.oak',
  },
  'fake-pine': {},
  'fake-lakeside': {
    signup_referrer: 'https://www.servaiapay.com/',
  },
  'fake-orphan': {
    signup_utm_source: 'meta',
    signup_utm_medium: 'paid_social',
    signup_utm_campaign: 'spring_test',
    signup_utm_content: 'video_a',
  },
}

export function loadFakeAdminAttribution() {
  const rows = companies.map((company) =>
    buildAttributionReportRow({ ...company, ...attributionById[company.id] }, payments, deposits),
  )
  return {
    rows,
    summary: summarizeAttribution(rows),
    migrationApplied: true,
  }
}
