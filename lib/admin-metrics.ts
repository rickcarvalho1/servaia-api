/**
 * Owner admin metrics for the relaunched Free / Pro product.
 * Amounts in this module are integer cents unless a name says otherwise.
 */

import {
  calculateAchCharge,
  calculateApplicationFeeCents,
  calculateCardCharge,
  dollarsToCents,
  isAchPaymentMethod,
} from '@/lib/fees'
import { FREE_CUSTOMER_LIMIT, isProActive, PRO_PRICE_CENTS, type PlanCompany } from '@/lib/pro'

export const SUCCESSFUL_PAYMENT_STATUSES = ['charged', 'succeeded'] as const
export const REAL_PAYMENT_STATUSES = [
  'charged',
  'succeeded',
  'refunded',
  'disputed',
  'processing',
  'deposit_paid',
] as const

export const NEAR_FREE_CUSTOMER_LIMIT = 8
export const ADMIN_PAGE_SIZE = 1000

export type AdminCompany = PlanCompany & {
  id: string
  name?: string | null
  company_name?: string | null
  owner_name?: string | null
  owner_email?: string | null
  owner_phone?: string | null
  owner_id?: string | null
  created_at?: string | null
  stripe_account_id?: string | null
  stripe_connect_status?: string | null
}

export type AdminPayment = {
  id: string
  business_id?: string | null
  amount?: number | string | null
  payment_status?: string | null
  payment_method_type?: string | null
  completed_at?: string | null
  created_at?: string | null
  stripe_charge_id?: string | null
  application_fee_cents?: number | string | null
  application_fee?: number | string | null
  platform_fee_cents?: number | string | null
  stripe_fee_cents?: number | string | null
}

export type AdminQuoteDeposit = {
  id: string
  business_id?: string | null
  deposit_cents?: number | null
  deposit_status?: string | null
  deposit_paid_at?: string | null
  deposit_payment_intent_id?: string | null
}

export type AdminTeamMember = {
  business_id?: string | null
  user_id?: string | null
  role?: string | null
  active?: boolean | null
  email?: string | null
  full_name?: string | null
}

export type FeeSource = 'stored' | 'estimate' | 'mixed'

export type MoneyTotals = {
  volumeCents: number
  feesCollectedCents: number
  feesAfterStripeCents: number
  feeSource: FeeSource
  successfulCount: number
  refundCount: number
}

export type OverviewMetrics = {
  totalBusinesses: number
  freeCount: number
  proCount: number
  payingProCount: number
  mrrCents: number
  volumeThisMonthCents: number
  volumeAllTimeCents: number
  feesCollectedThisMonthCents: number
  feesAfterStripeThisMonthCents: number
  feeSourceThisMonth: FeeSource
  refundsThisMonthCount: number
}

export type SetupStatus = 'not_connected' | 'pending' | 'restricted' | 'ready'

export type BusinessListRow = {
  id: string
  name: string
  plan: 'free' | 'pro'
  customerCount: number
  customerLabel: string
  setupStatus: SetupStatus
  setupLabel: string
  lastSuccessfulChargeAt: string | null
  signupAt: string | null
  ownerName: string | null
  ownerEmail: string | null
  ownerPhone: string | null
}

export type AttentionItem = {
  id: string
  businessId: string
  businessName: string
  kind:
    | 'payouts_not_connected'
    | 'no_first_charge'
    | 'free_customer_cap'
    | 'failed_payment'
    | 'open_dispute'
    | 'pro_past_due'
    | 'no_linked_owner'
  message: string
}

export type BusinessFilters = {
  search?: string
  plan?: 'all' | 'free' | 'pro'
  setup?: 'all' | SetupStatus
}

export function businessDisplayName(company: Pick<AdminCompany, 'company_name' | 'name'>): string {
  return (company.company_name || company.name || 'Untitled business').trim() || 'Untitled business'
}

export function isSuccessfulPaymentStatus(status: string | null | undefined): boolean {
  return SUCCESSFUL_PAYMENT_STATUSES.includes((status || '') as (typeof SUCCESSFUL_PAYMENT_STATUSES)[number])
}

export function isRefundedPaymentStatus(status: string | null | undefined): boolean {
  return (status || '') === 'refunded'
}

export function isFailedPaymentStatus(status: string | null | undefined): boolean {
  return (status || '') === 'failed'
}

export function isOpenDisputeStatus(status: string | null | undefined): boolean {
  return (status || '') === 'disputed'
}

export function isRealPaymentStatus(status: string | null | undefined): boolean {
  return REAL_PAYMENT_STATUSES.includes((status || '') as (typeof REAL_PAYMENT_STATUSES)[number])
}

export function paymentAmountCents(payment: Pick<AdminPayment, 'amount'>): number {
  return Math.max(0, dollarsToCents(payment.amount ?? 0))
}

export function monthBounds(now = new Date()): { start: Date; end: Date } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0))
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0))
  return { start, end }
}

export function isInMonth(iso: string | null | undefined, now = new Date()): boolean {
  if (!iso) return false
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return false
  const { start, end } = monthBounds(now)
  return date.getTime() >= start.getTime() && date.getTime() < end.getTime()
}

function storedFeeCents(payment: AdminPayment): number | null {
  const candidates = [
    payment.application_fee_cents,
    payment.platform_fee_cents,
    payment.application_fee,
  ]
  for (const raw of candidates) {
    if (raw == null || raw === '') continue
    const value = Number(raw)
    if (!Number.isFinite(value)) continue
    if (raw === payment.application_fee && payment.application_fee_cents == null && payment.platform_fee_cents == null) {
      return Math.max(0, dollarsToCents(value))
    }
    return Math.max(0, Math.round(value))
  }
  return null
}

function storedStripeFeeCents(payment: AdminPayment): number | null {
  if (payment.stripe_fee_cents == null || payment.stripe_fee_cents === '') return null
  const value = Number(payment.stripe_fee_cents)
  if (!Number.isFinite(value)) return null
  return Math.max(0, Math.round(value))
}

export function estimateCollectedFeeCents(amountCents: number, method?: string | null): number {
  if (isAchPaymentMethod(method)) {
    return calculateAchCharge(amountCents).applicationFeeCents
  }
  return calculateApplicationFeeCents(amountCents)
}

export function estimateStripeCostCents(amountCents: number, method?: string | null): number {
  if (isAchPaymentMethod(method)) {
    const breakdown = calculateAchCharge(amountCents)
    return breakdown.estimatedStripeFeeCents + breakdown.estimatedPayoutFeeCents
  }
  const card = calculateCardCharge({ jobAmountCents: amountCents, surchargeEnabled: false })
  return card.estimatedStripeFeeCents
}

export function feesForCharge(input: {
  amountCents: number
  method?: string | null
  storedCollectedCents?: number | null
  storedStripeCents?: number | null
}): { collectedCents: number; afterStripeCents: number; source: FeeSource } {
  const collectedStored = input.storedCollectedCents
  const stripeStored = input.storedStripeCents
  const collectedCents =
    collectedStored != null ? collectedStored : estimateCollectedFeeCents(input.amountCents, input.method)
  const stripeCents =
    stripeStored != null ? stripeStored : estimateStripeCostCents(input.amountCents, input.method)
  const collectedFromStore = collectedStored != null
  const stripeFromStore = stripeStored != null
  let source: FeeSource = 'estimate'
  if (collectedFromStore && stripeFromStore) source = 'stored'
  else if (collectedFromStore || stripeFromStore) source = 'mixed'
  return {
    collectedCents,
    afterStripeCents: collectedCents - stripeCents,
    source,
  }
}

export function feesForPayment(payment: AdminPayment) {
  return feesForCharge({
    amountCents: paymentAmountCents(payment),
    method: payment.payment_method_type,
    storedCollectedCents: storedFeeCents(payment),
    storedStripeCents: storedStripeFeeCents(payment),
  })
}

function mergeFeeSource(current: FeeSource | null, next: FeeSource): FeeSource {
  if (!current) return next
  if (current === next) return current
  return 'mixed'
}

export function emptyMoneyTotals(): MoneyTotals {
  return {
    volumeCents: 0,
    feesCollectedCents: 0,
    feesAfterStripeCents: 0,
    feeSource: 'estimate',
    successfulCount: 0,
    refundCount: 0,
  }
}

export function addSuccessfulCharge(totals: MoneyTotals, amountCents: number, fees: ReturnType<typeof feesForCharge>): MoneyTotals {
  return {
    volumeCents: totals.volumeCents + amountCents,
    feesCollectedCents: totals.feesCollectedCents + fees.collectedCents,
    feesAfterStripeCents: totals.feesAfterStripeCents + fees.afterStripeCents,
    feeSource: mergeFeeSource(totals.successfulCount === 0 && totals.refundCount === 0 ? null : totals.feeSource, fees.source),
    successfulCount: totals.successfulCount + 1,
    refundCount: totals.refundCount,
  }
}

export function depositAlreadyCounted(
  deposit: AdminQuoteDeposit,
  payments: AdminPayment[],
): boolean {
  const intentId = deposit.deposit_payment_intent_id
  if (!intentId) return false
  return payments.some((payment) => payment.stripe_charge_id === intentId)
}

export function collectMoneyEvents(payments: AdminPayment[], deposits: AdminQuoteDeposit[]) {
  const events: Array<{
    businessId: string | null
    amountCents: number
    at: string | null
    kind: 'success' | 'refund'
    fees: ReturnType<typeof feesForCharge>
  }> = []

  for (const payment of payments) {
    const amountCents = paymentAmountCents(payment)
    if (amountCents <= 0) continue
    const fees = feesForPayment(payment)
    const at = payment.completed_at || payment.created_at || null
    if (isSuccessfulPaymentStatus(payment.payment_status)) {
      events.push({
        businessId: payment.business_id || null,
        amountCents,
        at,
        kind: 'success',
        fees,
      })
    } else if (isRefundedPaymentStatus(payment.payment_status)) {
      events.push({
        businessId: payment.business_id || null,
        amountCents,
        at,
        kind: 'refund',
        fees,
      })
    }
  }

  for (const deposit of deposits) {
    const amountCents = Math.max(0, Math.round(Number(deposit.deposit_cents || 0)))
    if (amountCents <= 0) continue
    if (depositAlreadyCounted(deposit, payments)) continue
    const fees = feesForCharge({ amountCents, method: 'card' })
    if (deposit.deposit_status === 'paid') {
      events.push({
        businessId: deposit.business_id || null,
        amountCents,
        at: deposit.deposit_paid_at || null,
        kind: 'success',
        fees,
      })
    } else if (deposit.deposit_status === 'refunded') {
      events.push({
        businessId: deposit.business_id || null,
        amountCents,
        at: deposit.deposit_paid_at || null,
        kind: 'refund',
        fees,
      })
    }
  }

  return events
}

export function totalsFromEvents(
  events: ReturnType<typeof collectMoneyEvents>,
  options?: { monthOnly?: boolean; now?: Date },
): MoneyTotals {
  let totals = emptyMoneyTotals()
  const now = options?.now ?? new Date()
  for (const event of events) {
    if (options?.monthOnly && !isInMonth(event.at, now)) continue
    if (event.kind === 'success') {
      totals = addSuccessfulCharge(totals, event.amountCents, event.fees)
    } else {
      totals = {
        ...totals,
        feesCollectedCents: totals.feesCollectedCents + event.fees.collectedCents,
        feesAfterStripeCents: totals.feesAfterStripeCents + event.fees.afterStripeCents,
        feeSource: mergeFeeSource(totals.feeSource === 'estimate' && totals.successfulCount === 0 && totals.refundCount === 0 ? null : totals.feeSource, event.fees.source),
        refundCount: totals.refundCount + 1,
      }
    }
  }
  if (totals.successfulCount === 0 && totals.refundCount === 0) {
    totals.feeSource = 'estimate'
  }
  return totals
}

export function isPayingProSubscription(company: AdminCompany | null | undefined): boolean {
  if (!company) return false
  if (company.plan !== 'pro') return false
  if ((company.subscription_status || '').toLowerCase() !== 'active') return false
  return Boolean(company.stripe_subscription_id)
}

export function currentPlan(company: AdminCompany | null | undefined, now = new Date()): 'free' | 'pro' {
  return isProActive(company, now) ? 'pro' : 'free'
}

export function payoutSetupStatus(company: Pick<AdminCompany, 'stripe_account_id' | 'stripe_connect_status'>): SetupStatus {
  if (!company.stripe_account_id) return 'not_connected'
  const status = (company.stripe_connect_status || '').toLowerCase()
  if (status === 'active') return 'ready'
  if (status === 'restricted') return 'restricted'
  return 'pending'
}

export function payoutSetupLabel(status: SetupStatus): string {
  if (status === 'ready') return 'Payouts ready'
  if (status === 'restricted') return 'Stripe needs more information'
  if (status === 'pending') return 'Stripe setup started, not finished'
  return 'Payouts not connected'
}

export function customerCountLabel(plan: 'free' | 'pro', count: number): string {
  if (plan === 'free') return `${count}/${FREE_CUSTOMER_LIMIT}`
  return String(count)
}

export function hasLinkedOwner(
  company: AdminCompany,
  members: AdminTeamMember[],
): boolean {
  return members.some(
    (member) =>
      member.business_id === company.id &&
      member.role === 'owner' &&
      member.active !== false &&
      Boolean(member.user_id),
  )
}

export function lastSuccessfulChargeAt(
  businessId: string,
  payments: AdminPayment[],
  deposits: AdminQuoteDeposit[],
): string | null {
  const stamps: string[] = []
  for (const payment of payments) {
    if (payment.business_id !== businessId) continue
    if (!isSuccessfulPaymentStatus(payment.payment_status)) continue
    const stamp = payment.completed_at || payment.created_at
    if (stamp) stamps.push(stamp)
  }
  for (const deposit of deposits) {
    if (deposit.business_id !== businessId) continue
    if (deposit.deposit_status !== 'paid') continue
    if (depositAlreadyCounted(deposit, payments)) continue
    if (deposit.deposit_paid_at) stamps.push(deposit.deposit_paid_at)
  }
  if (stamps.length === 0) return null
  return stamps.sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0]
}

export function buildBusinessListRow(input: {
  company: AdminCompany
  customerCount: number
  payments: AdminPayment[]
  deposits: AdminQuoteDeposit[]
  now?: Date
}): BusinessListRow {
  const plan = currentPlan(input.company, input.now)
  const setupStatus = payoutSetupStatus(input.company)
  return {
    id: input.company.id,
    name: businessDisplayName(input.company),
    plan,
    customerCount: input.customerCount,
    customerLabel: customerCountLabel(plan, input.customerCount),
    setupStatus,
    setupLabel: payoutSetupLabel(setupStatus),
    lastSuccessfulChargeAt: lastSuccessfulChargeAt(input.company.id, input.payments, input.deposits),
    signupAt: input.company.created_at || null,
    ownerName: input.company.owner_name || null,
    ownerEmail: input.company.owner_email || null,
    ownerPhone: input.company.owner_phone || null,
  }
}

export function matchesBusinessFilters(row: BusinessListRow, filters: BusinessFilters): boolean {
  const plan = filters.plan || 'all'
  const setup = filters.setup || 'all'
  if (plan !== 'all' && row.plan !== plan) return false
  if (setup !== 'all' && row.setupStatus !== setup) return false
  const search = (filters.search || '').trim().toLowerCase()
  if (!search) return true
  const haystack = [row.name, row.ownerName, row.ownerEmail, row.ownerPhone]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return haystack.includes(search)
}

export function buildOverviewMetrics(input: {
  companies: AdminCompany[]
  payments: AdminPayment[]
  deposits: AdminQuoteDeposit[]
  now?: Date
}): OverviewMetrics {
  const now = input.now ?? new Date()
  const events = collectMoneyEvents(input.payments, input.deposits)
  const allTime = totalsFromEvents(events)
  const thisMonth = totalsFromEvents(events, { monthOnly: true, now })
  const proCount = input.companies.filter((company) => currentPlan(company, now) === 'pro').length
  const payingProCount = input.companies.filter((company) => isPayingProSubscription(company)).length
  return {
    totalBusinesses: input.companies.length,
    freeCount: input.companies.length - proCount,
    proCount,
    payingProCount,
    mrrCents: payingProCount * PRO_PRICE_CENTS,
    volumeThisMonthCents: thisMonth.volumeCents,
    volumeAllTimeCents: allTime.volumeCents,
    feesCollectedThisMonthCents: thisMonth.feesCollectedCents,
    feesAfterStripeThisMonthCents: thisMonth.feesAfterStripeCents,
    feeSourceThisMonth: thisMonth.feeSource,
    refundsThisMonthCount: thisMonth.refundCount,
  }
}

export function buildAttentionItems(input: {
  companies: AdminCompany[]
  customerCounts: Record<string, number>
  payments: AdminPayment[]
  deposits: AdminQuoteDeposit[]
  members: AdminTeamMember[]
  now?: Date
}): AttentionItem[] {
  const items: AttentionItem[] = []
  const now = input.now ?? new Date()

  for (const company of input.companies) {
    const name = businessDisplayName(company)
    const setup = payoutSetupStatus(company)
    const plan = currentPlan(company, now)
    const customers = input.customerCounts[company.id] || 0
    const lastCharge = lastSuccessfulChargeAt(company.id, input.payments, input.deposits)
    const companyPayments = input.payments.filter((payment) => payment.business_id === company.id)
    const failedPayments = companyPayments.filter((payment) => isFailedPaymentStatus(payment.payment_status))
    const failedDeposits = input.deposits.filter(
      (deposit) => deposit.business_id === company.id && deposit.deposit_status === 'failed',
    )
    const disputes = companyPayments.filter((payment) => isOpenDisputeStatus(payment.payment_status))

    if (setup === 'not_connected') {
      items.push({
        id: `${company.id}-payouts`,
        businessId: company.id,
        businessName: name,
        kind: 'payouts_not_connected',
        message: `${name} signed up but has not connected Stripe payouts, so they cannot get paid through Servaia yet.`,
      })
    } else if (setup === 'ready' && !lastCharge) {
      items.push({
        id: `${company.id}-first-charge`,
        businessId: company.id,
        businessName: name,
        kind: 'no_first_charge',
        message: `${name} connected payouts but has not taken a first successful payment yet.`,
      })
    } else if (setup === 'pending' || setup === 'restricted') {
      items.push({
        id: `${company.id}-payouts`,
        businessId: company.id,
        businessName: name,
        kind: 'payouts_not_connected',
        message:
          setup === 'restricted'
            ? `${name} started Stripe setup, but Stripe still needs more information before payouts can work.`
            : `${name} started Stripe setup but has not finished connecting payouts.`,
      })
    }

    if (plan === 'free' && customers >= NEAR_FREE_CUSTOMER_LIMIT) {
      const atCap = customers >= FREE_CUSTOMER_LIMIT
      items.push({
        id: `${company.id}-cap`,
        businessId: company.id,
        businessName: name,
        kind: 'free_customer_cap',
        message: atCap
          ? `${name} is on Free and already has ${customers} customers. The Free plan includes ${FREE_CUSTOMER_LIMIT}.`
          : `${name} is on Free and has ${customers} of ${FREE_CUSTOMER_LIMIT} customers.`,
      })
    }

    if (failedPayments.length + failedDeposits.length > 0) {
      const count = failedPayments.length + failedDeposits.length
      items.push({
        id: `${company.id}-failed`,
        businessId: company.id,
        businessName: name,
        kind: 'failed_payment',
        message:
          count === 1
            ? `${name} has a failed payment that needs a look.`
            : `${name} has ${count} failed payments that need a look.`,
      })
    }

    if (disputes.length > 0) {
      items.push({
        id: `${company.id}-dispute`,
        businessId: company.id,
        businessName: name,
        kind: 'open_dispute',
        message:
          disputes.length === 1
            ? `${name} has an open card dispute.`
            : `${name} has ${disputes.length} open card disputes.`,
      })
    }

    if (company.plan === 'pro' && (company.subscription_status || '').toLowerCase() === 'past_due') {
      items.push({
        id: `${company.id}-past-due`,
        businessId: company.id,
        businessName: name,
        kind: 'pro_past_due',
        message: `${name} is on Pro, but the $99 monthly payment is past due.`,
      })
    }

    if (!hasLinkedOwner(company, input.members)) {
      items.push({
        id: `${company.id}-owner`,
        businessId: company.id,
        businessName: name,
        kind: 'no_linked_owner',
        message: `${name} has no linked owner login, so nobody can sign in to run this business.`,
      })
    }
  }

  return items
}

export function namesMatchForDelete(typed: string | null | undefined, actual: string | null | undefined): boolean {
  return (typed || '').trim() === (actual || '').trim() && Boolean((actual || '').trim())
}

export function deleteBlockers(input: {
  company: AdminCompany
  payments: AdminPayment[]
  deposits: AdminQuoteDeposit[]
  now?: Date
}): string[] {
  const reasons: string[] = []
  const realPayments = input.payments.some((payment) => isRealPaymentStatus(payment.payment_status))
  const realDeposits = input.deposits.some(
    (deposit) => deposit.deposit_status === 'paid' || deposit.deposit_status === 'refunded',
  )
  if (realPayments || realDeposits) {
    reasons.push('This business has real payment history, so it cannot be deleted.')
  }

  const status = (input.company.subscription_status || '').toLowerCase()
  const hasLivePro =
    Boolean(input.company.stripe_subscription_id) &&
    (status === 'active' || status === 'trialing' || status === 'past_due' || isProActive(input.company, input.now))
  if (hasLivePro || isPayingProSubscription(input.company)) {
    reasons.push('This business has an active Pro subscription, so it cannot be deleted.')
  }

  if (input.company.stripe_account_id) {
    reasons.push('This business has a connected Stripe account, so it cannot be deleted.')
  }

  return reasons
}

export function paymentStatusLabel(status: string | null | undefined): string {
  const value = (status || '').toLowerCase()
  if (value === 'charged' || value === 'succeeded') return 'Paid'
  if (value === 'refunded') return 'Refunded'
  if (value === 'failed') return 'Failed'
  if (value === 'disputed') return 'Disputed'
  if (value === 'processing') return 'Processing'
  if (value === 'deposit_paid') return 'Deposit paid'
  if (value === 'pending') return 'Not paid yet'
  if (value === 'manual_collection') return 'Collected outside Servaia'
  return status || 'Unknown'
}

export function paymentMethodLabel(method: string | null | undefined): string {
  if (isAchPaymentMethod(method)) return 'Bank account'
  return 'Card'
}

export function billingStatusLabel(company: AdminCompany, now = new Date()): string {
  const status = (company.subscription_status || '').toLowerCase()
  if (currentPlan(company, now) === 'free') {
    if (status === 'canceled' || status === 'cancelled') return 'Pro canceled'
    return 'Not subscribed to Pro'
  }
  if (status === 'past_due') return 'Past due'
  if (status === 'trialing') return 'Trialing'
  if (status === 'canceled' || status === 'cancelled') return 'Canceled, paid period still open'
  if (status === 'active') return 'Paid'
  return status || 'Unknown'
}

export function formatUsdFromCents(cents: number): string {
  const sign = cents < 0 ? '-' : ''
  return `${sign}$${(Math.abs(cents) / 100).toFixed(2)}`
}

export function feeSourceLabel(source: FeeSource): string {
  if (source === 'stored') return 'Using stored fee amounts'
  if (source === 'mixed') return 'Some fees are stored, the rest are estimated from current pricing'
  return 'Estimated from current pricing, because fee amounts are not stored on payments'
}
