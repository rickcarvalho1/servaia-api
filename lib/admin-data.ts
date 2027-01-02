import { createAdminClient } from '@/lib/supabase/server'
import {
  ADMIN_PAGE_SIZE,
  buildAttentionItems,
  buildBusinessListRow,
  buildOverviewMetrics,
  businessDisplayName,
  currentPlan,
  deleteBlockers,
  type AdminCompany,
  type AdminPayment,
  type AdminQuoteDeposit,
  type AdminTeamMember,
  type AttentionItem,
  type BusinessListRow,
  type OverviewMetrics,
} from '@/lib/admin-metrics'
import type { AttributionCompany } from '@/lib/attribution-report'

type QueryResult<T> = { data: T[] | null; error: { message: string } | null }

async function fetchAllRows<T>(
  run: (from: number, to: number) => PromiseLike<QueryResult<T>>,
): Promise<T[]> {
  const rows: T[] = []
  let from = 0
  while (true) {
    const to = from + ADMIN_PAGE_SIZE - 1
    const { data, error } = await run(from, to)
    if (error) throw new Error(error.message)
    const page = data ?? []
    rows.push(...page)
    if (page.length < ADMIN_PAGE_SIZE) break
    from += ADMIN_PAGE_SIZE
  }
  return rows
}

async function fetchAllRowsAllowMissing<T>(
  run: (from: number, to: number) => PromiseLike<QueryResult<T>>,
): Promise<T[]> {
  try {
    return await fetchAllRows(run)
  } catch (error: any) {
    const message = String(error?.message || '')
    if (/does not exist|schema cache|could not find/i.test(message)) return []
    throw error
  }
}

const COMPANY_SELECT =
  'id, name, company_name, owner_name, owner_email, owner_phone, owner_id, created_at, plan, subscription_status, stripe_subscription_id, pro_current_period_end, stripe_account_id, stripe_connect_status'

const PAYMENT_SELECT =
  'id, business_id, amount, payment_status, payment_method_type, completed_at, created_at, stripe_charge_id, job_status, customer_id, quote_id, notes'

export async function loadAdminCompanies(): Promise<AdminCompany[]> {
  const admin = createAdminClient()
  return fetchAllRows<AdminCompany>((from, to) =>
    admin.from('service_companies').select(COMPANY_SELECT).order('created_at', { ascending: false }).range(from, to),
  )
}

export async function loadAdminPayments(): Promise<AdminPayment[]> {
  const admin = createAdminClient()
  return fetchAllRows<AdminPayment>((from, to) =>
    admin.from('payments').select(PAYMENT_SELECT).order('created_at', { ascending: false }).range(from, to),
  )
}

export async function loadAdminCustomers(): Promise<Array<{ id: string; business_id: string }>> {
  const admin = createAdminClient()
  return fetchAllRows((from, to) =>
    admin.from('customers').select('id, business_id').range(from, to),
  )
}

export async function loadAdminMembers(): Promise<AdminTeamMember[]> {
  const admin = createAdminClient()
  return fetchAllRows<AdminTeamMember>((from, to) =>
    admin.from('team_members').select('id, business_id, user_id, role, active, email, full_name, phone').range(from, to),
  )
}

const ATTRIBUTION_COMPANY_SELECT =
  `${COMPANY_SELECT}, signup_utm_source, signup_utm_medium, signup_utm_campaign, signup_utm_content, signup_utm_term, signup_fbclid, signup_gclid, signup_referrer, signup_landing_page, signup_captured_at`

export async function loadAdminAttributionCompanies(): Promise<{
  companies: AttributionCompany[]
  migrationApplied: boolean
}> {
  const admin = createAdminClient()
  try {
    const companies = await fetchAllRows<AttributionCompany>((from, to) =>
      admin.from('service_companies').select(ATTRIBUTION_COMPANY_SELECT).order('created_at', { ascending: false }).range(from, to),
    )
    return { companies, migrationApplied: true }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String((error as { message?: string } | null)?.message || '')
    if (/signup_utm_|schema cache|could not find|does not exist/i.test(message)) {
      const companies = await loadAdminCompanies()
      return { companies, migrationApplied: false }
    }
    throw error
  }
}

export async function loadAdminQuoteDeposits(): Promise<AdminQuoteDeposit[]> {
  const admin = createAdminClient()
  return fetchAllRowsAllowMissing<AdminQuoteDeposit>((from, to) =>
    admin
      .from('quotes')
      .select('id, business_id, deposit_cents, deposit_status, deposit_paid_at, deposit_payment_intent_id')
      .range(from, to),
  )
}

export type AdminReferralRow = {
  id: string
  referrerName: string
  referredName: string
  status: string
  rewardAppliedAt: string | null
}

export type AdminDashboardData = {
  overview: OverviewMetrics
  businesses: BusinessListRow[]
  attention: AttentionItem[]
  referrals: AdminReferralRow[]
  smsUsage: Array<{ businessName: string; month: string; smsCount: number; emailFallbackCount: number }>
}

export async function loadAdminDashboard(now = new Date()): Promise<AdminDashboardData> {
  const [companies, payments, customers, members, deposits, referralRows, smsRows] = await Promise.all([
    loadAdminCompanies(),
    loadAdminPayments(),
    loadAdminCustomers(),
    loadAdminMembers(),
    loadAdminQuoteDeposits(),
    fetchAllRowsAllowMissing<{
      id: string
      referrer_business_id: string
      referred_business_id: string
      status: string
      reward_applied_at?: string | null
    }>((from, to) =>
      createAdminClient()
        .from('referrals')
        .select('id, referrer_business_id, referred_business_id, status, reward_applied_at')
        .order('created_at', { ascending: false })
        .range(from, to),
    ),
    fetchAllRowsAllowMissing<{ business_id: string; month: string; sms_count: number; email_fallback_count: number }>((from, to) =>
      createAdminClient()
        .from('sms_usage_monthly')
        .select('business_id, month, sms_count, email_fallback_count')
        .range(from, to),
    ),
  ])

  const customerCounts: Record<string, number> = {}
  for (const customer of customers) {
    if (!customer.business_id) continue
    customerCounts[customer.business_id] = (customerCounts[customer.business_id] || 0) + 1
  }

  const businesses = companies.map((company) =>
    buildBusinessListRow({
      company,
      customerCount: customerCounts[company.id] || 0,
      payments,
      deposits,
      now,
    }),
  )

  const names = new Map(companies.map((company) => [company.id, businessDisplayName(company)]))
  return {
    overview: buildOverviewMetrics({ companies, payments, deposits, now }),
    businesses,
    attention: buildAttentionItems({
      companies,
      customerCounts,
      payments,
      deposits,
      members,
      now,
    }),
    smsUsage: smsRows.map((row) => ({
      businessName: names.get(row.business_id) || 'Unknown business',
      month: row.month,
      smsCount: Number(row.sms_count || 0),
      emailFallbackCount: Number(row.email_fallback_count || 0),
    })),
    referrals: referralRows.map((row) => ({
      id: row.id,
      referrerName: names.get(row.referrer_business_id) || 'Unknown business',
      referredName: names.get(row.referred_business_id) || 'Unknown business',
      status: row.status,
      rewardAppliedAt: row.reward_applied_at || null,
    })),
  }
}

export type QuoteStatusCount = { status: string; count: number }

export type AdminBusinessDetail = {
  company: AdminCompany & { planLabel: 'free' | 'pro' }
  setupSteps: Array<{ id: string; label: string; done: boolean }>
  quotesByStatus: QuoteStatusCount[]
  jobs: Array<{
    id: string
    customerName: string
    amount: number
    jobStatus: string | null
    paymentStatus: string | null
    when: string | null
  }>
  payments: Array<{
    id: string
    customerName: string
    amount: number
    status: string
    method: string | null
    when: string | null
  }>
  refunds: Array<{
    id: string
    label: string
    amountCents: number
    when: string | null
  }>
  team: Array<{
    id: string
    name: string
    email: string | null
    role: string
    active: boolean
  }>
  customerCount: number
  deleteBlockers: string[]
}

export async function loadAdminBusinessDetail(businessId: string, now = new Date()): Promise<AdminBusinessDetail | null> {
  const admin = createAdminClient()
  const { data: company } = await admin.from('service_companies').select(COMPANY_SELECT).eq('id', businessId).maybeSingle()
  if (!company) return null

  const [customers, payments, members, quotes, services] = await Promise.all([
    fetchAllRows<{ id: string; full_name?: string | null; card_status?: string | null }>((from, to) =>
      admin.from('customers').select('id, full_name, card_status').eq('business_id', businessId).range(from, to),
    ),
    fetchAllRows<AdminPayment & { job_status?: string | null; customers?: { full_name?: string | null } | null }>((from, to) =>
      admin
        .from('payments')
        .select(`${PAYMENT_SELECT}, customers(full_name)`)
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .range(from, to),
    ),
    fetchAllRows<AdminTeamMember & { id: string; phone?: string | null }>((from, to) =>
      admin
        .from('team_members')
        .select('id, business_id, user_id, role, active, email, full_name, phone')
        .eq('business_id', businessId)
        .range(from, to),
    ),
    fetchAllRowsAllowMissing<{ id: string; status: string; deposit_cents?: number | null; deposit_status?: string | null; deposit_paid_at?: string | null; deposit_payment_intent_id?: string | null }>((from, to) =>
      admin
        .from('quotes')
        .select('id, status, deposit_cents, deposit_status, deposit_paid_at, deposit_payment_intent_id')
        .eq('business_id', businessId)
        .range(from, to),
    ),
    fetchAllRows<{ id: string }>((from, to) =>
      admin.from('services').select('id').eq('business_id', businessId).range(from, to),
    ),
  ])

  const deposits: AdminQuoteDeposit[] = quotes.map((quote) => ({
    id: quote.id,
    business_id: businessId,
    deposit_cents: quote.deposit_cents,
    deposit_status: quote.deposit_status,
    deposit_paid_at: quote.deposit_paid_at,
    deposit_payment_intent_id: quote.deposit_payment_intent_id,
  }))

  const quoteCounts = new Map<string, number>()
  for (const quote of quotes) {
    quoteCounts.set(quote.status, (quoteCounts.get(quote.status) || 0) + 1)
  }

  const hasCustomer = customers.length > 0
  const hasCard = customers.some((customer) => customer.card_status === 'active' || customer.card_status === 'authorized')
  const hasService = services.length > 0
  const hasJob = payments.length > 0
  const hasCompletedJob = payments.some((payment) => payment.job_status === 'completed')
  const hasTeam = members.filter((member) => member.active !== false).length > 1
  const payoutsReady = company.stripe_connect_status === 'active' && Boolean(company.stripe_account_id)

  return {
    company: {
      ...(company as AdminCompany),
      planLabel: currentPlan(company as AdminCompany, now),
    },
    setupSteps: [
      { id: 'payouts', label: 'Connect Stripe payouts', done: payoutsReady },
      { id: 'customer', label: 'Add a customer', done: hasCustomer },
      { id: 'card', label: 'Save a customer card or bank account', done: hasCard },
      { id: 'services', label: 'Add services and prices', done: hasService },
      { id: 'job', label: 'Create a job', done: hasJob },
      { id: 'complete', label: 'Complete a job', done: hasCompletedJob },
      { id: 'team', label: 'Invite a team member', done: hasTeam },
    ],
    quotesByStatus: ['draft', 'sent', 'approved', 'declined', 'expired'].map((status) => ({
      status,
      count: quoteCounts.get(status) || 0,
    })),
    jobs: payments.map((payment) => ({
      id: payment.id,
      customerName: payment.customers?.full_name || 'Unknown customer',
      amount: Number(payment.amount || 0),
      jobStatus: payment.job_status || null,
      paymentStatus: payment.payment_status || null,
      when: payment.completed_at || payment.created_at || null,
    })),
    payments: payments
      .filter((payment) =>
        ['charged', 'succeeded', 'failed', 'processing', 'refunded', 'disputed', 'deposit_paid'].includes(
          payment.payment_status || '',
        ),
      )
      .map((payment) => ({
        id: payment.id,
        customerName: payment.customers?.full_name || 'Unknown customer',
        amount: Number(payment.amount || 0),
        status: payment.payment_status || 'unknown',
        method: payment.payment_method_type || null,
        when: payment.completed_at || payment.created_at || null,
      })),
    refunds: [
      ...payments
        .filter((payment) => payment.payment_status === 'refunded')
        .map((payment) => ({
          id: payment.id,
          label: `${payment.customers?.full_name || 'Customer'} payment refunded`,
          amountCents: Math.round(Number(payment.amount || 0) * 100),
          when: payment.completed_at || payment.created_at || null,
        })),
      ...deposits
        .filter((deposit) => deposit.deposit_status === 'refunded')
        .map((deposit) => ({
          id: `deposit-${deposit.id}`,
          label: 'Quote deposit refunded',
          amountCents: Math.max(0, Math.round(Number(deposit.deposit_cents || 0))),
          when: deposit.deposit_paid_at || null,
        })),
    ],
    team: members.map((member) => ({
      id: member.id,
      name: member.full_name || 'Unnamed',
      email: member.email || null,
      role: member.role || 'tech',
      active: member.active !== false,
    })),
    customerCount: customers.length,
    deleteBlockers: deleteBlockers({
      company: company as AdminCompany,
      payments,
      deposits,
      now,
    }),
  }
}

export function companyNameForDelete(company: AdminCompany): string {
  return businessDisplayName(company)
}
