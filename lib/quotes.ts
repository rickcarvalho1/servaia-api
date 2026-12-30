/**
 * Quote money, locking, public-link, and idempotency rules.
 * Amounts are always calculated on the server from line items.
 */

import { calculateApplicationFeeCents, dollarsToCents } from '@/lib/fees'
import { customerBelongsToBusiness } from '@/lib/same-business'

export const QUOTE_STATUSES = ['draft', 'sent', 'approved', 'declined', 'expired'] as const
export type QuoteStatus = (typeof QUOTE_STATUSES)[number]

export const DEPOSIT_STATUSES = ['none', 'pending', 'paid', 'failed', 'refunded'] as const
export type DepositStatus = (typeof DEPOSIT_STATUSES)[number]

export const QUOTE_LINK_TTL_MS = 14 * 24 * 60 * 60 * 1000
export const MIN_CARD_CENTS = 50
export const QUOTE_TOKEN_BYTES = 32

export type QuoteLineInput = {
  description?: string
  name?: string
  quantity?: number | string
  price?: number | string
  unitPrice?: number | string
  unit_price_cents?: number
}

export type PreparedQuoteLine = {
  description: string
  quantity: number
  unit_price_cents: number
  line_total_cents: number
}

export type QuoteMoney = {
  lines: PreparedQuoteLine[]
  totalCents: number
  depositCents: number
  remainingCents: number
}

export type QuoteRecord = {
  id: string
  business_id: string
  customer_id: string
  status: QuoteStatus | string
  token?: string | null
  token_expires_at?: string | null
  total_cents: number
  deposit_cents: number
  deposit_status: DepositStatus | string
  deposit_payment_intent_id?: string | null
  job_id?: string | null
  notes?: string | null
}

export type PublicQuoteView = {
  status: string
  businessName: string
  customerName: string
  notes: string | null
  expiresAt: string | null
  lines: Array<{ description: string; quantity: number; unitPriceCents: number; lineTotalCents: number }>
  totalCents: number
  depositCents: number
  remainingCents: number
  depositRequired: boolean
  cardOnFile: boolean
  cardLabel: string | null
  payoutsReady: boolean
  hasPhone: boolean
}

export function isQuoteTokenFormat(token: string | null | undefined): boolean {
  return typeof token === 'string' && /^[a-f0-9]{64}$/.test(token)
}

export function quoteIsEditable(status: string | null | undefined): boolean {
  return status === 'draft'
}

export function quoteIsLocked(status: string | null | undefined): boolean {
  return !quoteIsEditable(status)
}

export function quoteBelongsToBusiness(
  quoteBusinessId: string | null | undefined,
  businessId: string | null | undefined,
): boolean {
  return customerBelongsToBusiness(quoteBusinessId, businessId)
}

export function quoteCustomerMatches(
  quote: { business_id?: string | null; customer_id?: string | null },
  customer: { id?: string | null; business_id?: string | null },
  businessId: string,
): boolean {
  return (
    quoteBelongsToBusiness(quote.business_id, businessId) &&
    customerBelongsToBusiness(customer.business_id, businessId) &&
    Boolean(quote.customer_id && customer.id && quote.customer_id === customer.id)
  )
}

export function prepareQuoteLines(rawLines: QuoteLineInput[]): PreparedQuoteLine[] {
  return rawLines
    .map((line) => {
      const description = String(line.description || line.name || '').trim()
      const quantity = Number(line.quantity ?? 1)
      const unitPriceCents =
        line.unit_price_cents != null
          ? Math.round(Number(line.unit_price_cents))
          : dollarsToCents(line.unitPrice ?? line.price ?? 0)
      const safeQuantity = Number.isFinite(quantity) ? quantity : 0
      const safeUnit = Number.isFinite(unitPriceCents) ? Math.max(0, unitPriceCents) : 0
      return {
        description,
        quantity: safeQuantity,
        unit_price_cents: safeUnit,
        line_total_cents: Math.round(safeQuantity * safeUnit),
      }
    })
    .filter((line) => line.description && line.quantity > 0)
}

export function quoteTotalCents(lines: PreparedQuoteLine[]): number {
  return lines.reduce((sum, line) => sum + line.line_total_cents, 0)
}

export function remainingBalanceCents(totalCents: number, depositPaidCents: number): number {
  const total = Math.max(0, Math.round(totalCents))
  const paid = Math.max(0, Math.round(depositPaidCents))
  return Math.max(0, total - paid)
}

export function depositCreditCents(quote: {
  deposit_cents?: number | null
  deposit_status?: string | null
}): number {
  if (quote.deposit_status === 'paid') {
    return Math.max(0, Math.round(Number(quote.deposit_cents || 0)))
  }
  return 0
}

export function remainingForQuote(quote: {
  total_cents?: number | null
  deposit_cents?: number | null
  deposit_status?: string | null
}): number {
  return remainingBalanceCents(Number(quote.total_cents || 0), depositCreditCents(quote))
}

export function normalizeDepositCents(
  depositInput: number | string | null | undefined,
  totalCents: number,
): { ok: true; depositCents: number } | { ok: false; error: string } {
  if (depositInput == null || depositInput === '') {
    return { ok: true, depositCents: 0 }
  }

  const depositCents =
    typeof depositInput === 'string' && depositInput.includes('.')
      ? dollarsToCents(depositInput)
      : Math.round(Number(depositInput))

  if (!Number.isFinite(depositCents) || depositCents < 0) {
    return { ok: false, error: 'Deposit must be zero or a positive amount' }
  }
  if (depositCents === 0) return { ok: true, depositCents: 0 }
  if (depositCents < MIN_CARD_CENTS) {
    return { ok: false, error: 'Deposit must be at least $0.50' }
  }
  if (depositCents > totalCents) {
    return { ok: false, error: 'Deposit cannot be more than the quote total' }
  }

  const remaining = remainingBalanceCents(totalCents, depositCents)
  if (remaining > 0 && remaining < MIN_CARD_CENTS) {
    return {
      ok: false,
      error: 'Leave at least $0.50 as the remaining balance, or set the deposit equal to the total',
    }
  }

  return { ok: true, depositCents }
}

export function buildQuoteMoney(
  rawLines: QuoteLineInput[],
  depositInput?: number | string | null,
): { ok: true; money: QuoteMoney } | { ok: false; error: string } {
  const lines = prepareQuoteLines(rawLines)
  const totalCents = quoteTotalCents(lines)
  if (lines.length === 0 || totalCents <= 0) {
    return { ok: false, error: 'Add at least one line item with a price' }
  }
  if (totalCents < MIN_CARD_CENTS) {
    return { ok: false, error: 'Quote total must be at least $0.50' }
  }

  const deposit = normalizeDepositCents(depositInput, totalCents)
  if (!deposit.ok) return deposit

  return {
    ok: true,
    money: {
      lines,
      totalCents,
      depositCents: deposit.depositCents,
      remainingCents: remainingBalanceCents(totalCents, deposit.depositCents),
    },
  }
}

export function quoteChargeFees(totalCents: number, depositCents: number) {
  const deposit = Math.max(0, Math.round(depositCents))
  const remaining = remainingBalanceCents(totalCents, deposit)
  const depositFeeCents = deposit > 0 ? calculateApplicationFeeCents(deposit) : 0
  const balanceFeeCents = remaining > 0 ? calculateApplicationFeeCents(remaining) : 0
  const singleChargeFeeCents = calculateApplicationFeeCents(totalCents)
  return {
    totalCents,
    depositCents: deposit,
    remainingCents: remaining,
    depositFeeCents,
    balanceFeeCents,
    combinedFeeCents: depositFeeCents + balanceFeeCents,
    singleChargeFeeCents,
    customerPaysCents: totalCents,
    surchargeCents: 0,
  }
}

export function quoteLinkState(
  quote: {
    status?: string | null
    token_expires_at?: string | null
  } | null,
  now = new Date(),
): 'invalid' | 'expired' | 'declined' | 'approved' | 'ready' {
  if (!quote?.status) return 'invalid'
  if (quote.status === 'declined') return 'declined'
  if (quote.status === 'approved') return 'approved'
  if (quote.status === 'expired') return 'expired'
  if (quote.status === 'draft') return 'invalid'
  if (quote.status !== 'sent') return 'invalid'
  if (quote.token_expires_at) {
    const expires = new Date(quote.token_expires_at)
    if (!Number.isNaN(expires.getTime()) && expires.getTime() <= now.getTime()) {
      return 'expired'
    }
  }
  return 'ready'
}

export function canApproveQuote(state: ReturnType<typeof quoteLinkState>): boolean {
  return state === 'ready'
}

export function canDeclineQuote(state: ReturnType<typeof quoteLinkState>): boolean {
  return state === 'ready'
}

export function stripeObjectId(
  value: string | { id?: string | null } | null | undefined,
): string | null {
  if (!value) return null
  if (typeof value === 'string') return value || null
  return value.id || null
}

export function quoteStripeMetadataMatches(params: {
  metadata?: Record<string, string> | null
  quoteId: string
  token: string
  kind: string
}): boolean {
  const metadata = params.metadata || {}
  if (!params.quoteId || !params.token) return false
  if (metadata.kind !== params.kind) return false
  if (!metadata.quoteId || metadata.quoteId !== params.quoteId) return false
  if (!metadata.token || metadata.token !== params.token) return false
  return true
}

export function quoteStripeCustomerMatches(
  stripeCustomer: string | { id?: string | null } | null | undefined,
  expectedCustomerId: string | null | undefined,
): boolean {
  const actual = stripeObjectId(stripeCustomer)
  return Boolean(expectedCustomerId && actual && actual === expectedCustomerId)
}

export function stripeSetupVerified(params: {
  status?: string | null
  metadata?: Record<string, string> | null
  setupCustomer?: string | { id?: string | null } | null
  quoteId: string
  token: string
  stripeCustomerId?: string | null
}): boolean {
  if (params.status !== 'succeeded') return false
  if (!quoteStripeMetadataMatches({
    metadata: params.metadata,
    quoteId: params.quoteId,
    token: params.token,
    kind: 'quote_setup',
  })) {
    return false
  }
  return quoteStripeCustomerMatches(params.setupCustomer, params.stripeCustomerId)
}

export function stripeDepositVerified(params: {
  status?: string | null
  amount?: number | null
  metadata?: Record<string, string> | null
  paymentCustomer?: string | { id?: string | null } | null
  quoteId: string
  depositCents: number
  token?: string | null
  stripeCustomerId?: string | null
}): boolean {
  if (params.status !== 'succeeded') return false
  if (Math.round(Number(params.amount || 0)) !== Math.round(params.depositCents)) return false
  if (!params.token) return false
  if (!quoteStripeMetadataMatches({
    metadata: params.metadata,
    quoteId: params.quoteId,
    token: params.token,
    kind: 'quote_deposit',
  })) {
    return false
  }
  return quoteStripeCustomerMatches(params.paymentCustomer, params.stripeCustomerId)
}

export function canMarkDepositPaid(params: {
  currentStatus?: string | null
  verified: boolean
}): boolean {
  if (!params.verified) return false
  return params.currentStatus !== 'paid' && params.currentStatus !== 'refunded'
}

export function shouldCreateJobFromQuote(quote: {
  status?: string | null
  job_id?: string | null
}): boolean {
  return quote.status === 'approved' && !quote.job_id
}

export function quoteChargeKey(
  kind: 'deposit' | 'balance' | 'setup' | 'job' | 'refund-deposit' | 'refund-balance',
  id: string,
): string {
  return `servaia:quote-${kind}:${id}`
}

export function publicQuotePayload(input: {
  quote: QuoteRecord
  lines: Array<{ description: string; quantity: number; unit_price_cents: number }>
  businessName: string
  customerName: string
  cardOnFile?: boolean
  cardLabel?: string | null
  payoutsReady?: boolean
  hasPhone?: boolean
}): PublicQuoteView {
  const remainingCents = remainingForQuote(input.quote)
  return {
    status: String(input.quote.status),
    businessName: input.businessName,
    customerName: input.customerName,
    notes: input.quote.notes || null,
    expiresAt: input.quote.token_expires_at || null,
    lines: input.lines.map((line) => ({
      description: line.description,
      quantity: Number(line.quantity),
      unitPriceCents: line.unit_price_cents,
      lineTotalCents: Math.round(Number(line.quantity) * line.unit_price_cents),
    })),
    totalCents: input.quote.total_cents,
    depositCents: input.quote.deposit_cents,
    remainingCents,
    depositRequired: input.quote.deposit_cents > 0,
    cardOnFile: Boolean(input.cardOnFile),
    cardLabel: input.cardLabel || null,
    payoutsReady: input.payoutsReady !== false,
    hasPhone: Boolean(input.hasPhone),
  }
}

export function quoteExpiryDate(from = new Date()): Date {
  return new Date(from.getTime() + QUOTE_LINK_TTL_MS)
}

export function completionChargeCents(quote: {
  total_cents?: number | null
  deposit_cents?: number | null
  deposit_status?: string | null
} | null, fallbackTotalCents: number): number {
  if (!quote) return Math.max(0, Math.round(fallbackTotalCents))
  return remainingForQuote(quote)
}
