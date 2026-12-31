import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { calculateApplicationFeeCents } from '../lib/fees'
import { canAddCustomers } from '../lib/pro'
import {
  buildQuoteMoney,
  canApproveQuote,
  canDeclineQuote,
  canMarkDepositPaid,
  completionChargeCents,
  isQuoteTokenFormat,
  normalizeDepositCents,
  publicQuotePayload,
  quoteBelongsToBusiness,
  quoteChargeFees,
  quoteChargeKey,
  quoteCustomerMatches,
  quoteIsEditable,
  quoteIsLocked,
  quoteLinkState,
  remainingBalanceCents,
  remainingForQuote,
  shouldCreateJobFromQuote,
  quoteStripeCustomerMatches,
  quoteStripeMetadataMatches,
  stripeDepositVerified,
  stripeSetupVerified,
} from '../lib/quotes'

describe('quote money', () => {
  it('calculates totals from line items on the server', () => {
    const built = buildQuoteMoney([
      { description: 'Labor', quantity: 2, price: 50 },
      { description: 'Materials', quantity: 1, unitPrice: 25.5 },
    ])
    expect(built.ok).toBe(true)
    if (!built.ok) return
    expect(built.money.totalCents).toBe(12550)
    expect(built.money.depositCents).toBe(0)
    expect(built.money.remainingCents).toBe(12550)
  })

  it('charges only the remaining balance after a paid deposit', () => {
    expect(remainingBalanceCents(10000, 3000)).toBe(7000)
    expect(remainingForQuote({ total_cents: 10000, deposit_cents: 3000, deposit_status: 'paid' })).toBe(7000)
    expect(remainingForQuote({ total_cents: 10000, deposit_cents: 3000, deposit_status: 'pending' })).toBe(10000)
    expect(completionChargeCents({ total_cents: 10000, deposit_cents: 10000, deposit_status: 'paid' }, 10000)).toBe(0)
  })

  it('does not credit a refunded deposit against the remaining balance', () => {
    expect(remainingForQuote({ total_cents: 10000, deposit_cents: 3000, deposit_status: 'refunded' })).toBe(10000)
  })

  it('rejects deposits that leave an unchargeable remainder', () => {
    expect(normalizeDepositCents(9970, 10000).ok).toBe(false)
    expect(normalizeDepositCents(10000, 10000)).toEqual({ ok: true, depositCents: 10000 })
    expect(normalizeDepositCents(40, 10000).ok).toBe(false)
  })

  it('applies 3.5% + $0.30 to each destination charge when a job is split', () => {
    const split = quoteChargeFees(10000, 3000)
    expect(split.customerPaysCents).toBe(10000)
    expect(split.surchargeCents).toBe(0)
    expect(split.depositFeeCents).toBe(calculateApplicationFeeCents(3000))
    expect(split.balanceFeeCents).toBe(calculateApplicationFeeCents(7000))
    expect(split.depositFeeCents).toBe(135)
    expect(split.balanceFeeCents).toBe(275)
    expect(split.combinedFeeCents).toBe(410)
    expect(split.singleChargeFeeCents).toBe(380)
  })

  it('charges nothing extra when the deposit equals the total', () => {
    const full = quoteChargeFees(10000, 10000)
    expect(full.remainingCents).toBe(0)
    expect(full.balanceFeeCents).toBe(0)
    expect(full.depositFeeCents).toBe(380)
  })
})

describe('quote locking and public links', () => {
  it('locks every non-draft quote from edits', () => {
    expect(quoteIsEditable('draft')).toBe(true)
    expect(quoteIsLocked('sent')).toBe(true)
    expect(quoteIsLocked('approved')).toBe(true)
    expect(quoteIsLocked('declined')).toBe(true)
    expect(quoteIsLocked('expired')).toBe(true)
  })

  it('classifies expired, declined, approved, and invalid links', () => {
    const future = new Date(Date.now() + 86400000).toISOString()
    const past = new Date(Date.now() - 86400000).toISOString()
    expect(quoteLinkState(null)).toBe('invalid')
    expect(quoteLinkState({ status: 'draft', token_expires_at: future })).toBe('invalid')
    expect(quoteLinkState({ status: 'sent', token_expires_at: past })).toBe('expired')
    expect(quoteLinkState({ status: 'declined', token_expires_at: future })).toBe('declined')
    expect(quoteLinkState({ status: 'approved', token_expires_at: future })).toBe('approved')
    expect(quoteLinkState({ status: 'sent', token_expires_at: future })).toBe('ready')
    expect(canApproveQuote('ready')).toBe(true)
    expect(canApproveQuote('approved')).toBe(false)
    expect(canDeclineQuote('approved')).toBe(false)
  })

  it('requires unguessable 32-byte hex tokens', () => {
    expect(isQuoteTokenFormat('a'.repeat(64))).toBe(true)
    expect(isQuoteTokenFormat('short')).toBe(false)
    expect(isQuoteTokenFormat('g'.repeat(64))).toBe(false)
  })

  it('exposes only public quote fields', () => {
    const payload = publicQuotePayload({
      quote: {
        id: 'quote-1',
        business_id: 'biz-1',
        customer_id: 'cust-1',
        status: 'sent',
        token: 'secret-token',
        total_cents: 10000,
        deposit_cents: 2500,
        deposit_status: 'pending',
        deposit_payment_intent_id: 'pi_secret',
        job_id: null,
        notes: 'Gate code 12',
      },
      lines: [{ description: 'Service call', quantity: 1, unit_price_cents: 10000 }],
      businessName: 'Northside Services',
      customerName: 'Alex',
    })
    expect(payload).not.toHaveProperty('token')
    expect(payload).not.toHaveProperty('deposit_payment_intent_id')
    expect(JSON.stringify(payload)).not.toContain('pi_secret')
    expect(payload.totalCents).toBe(10000)
    expect(payload.businessName).toBe('Northside Services')
  })
})

describe('quote ownership', () => {
  it('rejects a quote from another business', () => {
    expect(quoteBelongsToBusiness('biz-1', 'biz-1')).toBe(true)
    expect(quoteBelongsToBusiness('biz-2', 'biz-1')).toBe(false)
    expect(quoteCustomerMatches(
      { business_id: 'biz-1', customer_id: 'cust-1' },
      { id: 'cust-1', business_id: 'biz-2' },
      'biz-1',
    )).toBe(false)
  })

  it('keeps the Free 10-customer cap independent of quotes', () => {
    const free = { plan: 'free', subscription_status: 'active' }
    expect(canAddCustomers(free, 10, 1)).toBe(false)
    expect(canAddCustomers(free, 9, 1)).toBe(true)
  })
})

describe('quote idempotency and verified deposits', () => {
  it('uses stable Stripe idempotency keys per quote action', () => {
    expect(quoteChargeKey('deposit', 'quote-1')).toBe('servaia:quote-deposit:quote-1')
    expect(quoteChargeKey('balance', 'job-1')).toBe('servaia:quote-balance:job-1')
    expect(quoteChargeKey('deposit', 'quote-1')).toBe(quoteChargeKey('deposit', 'quote-1'))
  })

  it('creates a job only once from an approved quote', () => {
    expect(shouldCreateJobFromQuote({ status: 'approved', job_id: null })).toBe(true)
    expect(shouldCreateJobFromQuote({ status: 'approved', job_id: 'job-1' })).toBe(false)
    expect(shouldCreateJobFromQuote({ status: 'sent', job_id: null })).toBe(false)
  })

  it('marks a deposit paid only after a matching succeeded Stripe result', () => {
    const verified = stripeDepositVerified({
      status: 'succeeded',
      amount: 3000,
      metadata: { kind: 'quote_deposit', quoteId: 'quote-1', token: 'abc' },
      paymentCustomer: 'cus_quote',
      quoteId: 'quote-1',
      depositCents: 3000,
      token: 'abc',
      stripeCustomerId: 'cus_quote',
    })
    expect(verified).toBe(true)
    expect(canMarkDepositPaid({ currentStatus: 'pending', verified })).toBe(true)
    expect(canMarkDepositPaid({ currentStatus: 'paid', verified })).toBe(false)

    expect(stripeDepositVerified({
      status: 'processing',
      amount: 3000,
      metadata: { kind: 'quote_deposit', quoteId: 'quote-1', token: 'abc' },
      paymentCustomer: 'cus_quote',
      quoteId: 'quote-1',
      depositCents: 3000,
      token: 'abc',
      stripeCustomerId: 'cus_quote',
    })).toBe(false)

    expect(stripeDepositVerified({
      status: 'succeeded',
      amount: 2999,
      metadata: { kind: 'quote_deposit', quoteId: 'quote-1', token: 'abc' },
      paymentCustomer: 'cus_quote',
      quoteId: 'quote-1',
      depositCents: 3000,
      token: 'abc',
      stripeCustomerId: 'cus_quote',
    })).toBe(false)

    expect(stripeDepositVerified({
      status: 'requires_action',
      amount: 3000,
      metadata: { kind: 'quote_deposit', quoteId: 'quote-1', token: 'abc' },
      paymentCustomer: 'cus_quote',
      quoteId: 'quote-1',
      depositCents: 3000,
      token: 'abc',
      stripeCustomerId: 'cus_quote',
    })).toBe(false)
  })

  it('rejects a deposit PaymentIntent that is missing quote, token, or customer metadata', () => {
    const base = {
      status: 'succeeded',
      amount: 3000,
      quoteId: 'quote-1',
      depositCents: 3000,
      token: 'abc',
      stripeCustomerId: 'cus_quote',
      paymentCustomer: 'cus_quote',
    }

    expect(stripeDepositVerified({
      ...base,
      metadata: { kind: 'quote_deposit', quoteId: 'quote-1' },
    })).toBe(false)
    expect(stripeDepositVerified({
      ...base,
      metadata: { kind: 'quote_deposit', token: 'abc' },
    })).toBe(false)
    expect(stripeDepositVerified({
      ...base,
      metadata: { kind: 'quote_deposit', quoteId: 'quote-1', token: 'abc' },
      paymentCustomer: 'cus_other',
    })).toBe(false)
    expect(stripeDepositVerified({
      ...base,
      metadata: { kind: 'quote_deposit', quoteId: 'quote-1', token: 'abc' },
      stripeCustomerId: null,
    })).toBe(false)
  })

  it('requires SetupIntent quote, token, and Stripe customer to match', () => {
    expect(stripeSetupVerified({
      status: 'succeeded',
      metadata: { kind: 'quote_setup', quoteId: 'quote-1', token: 'abc' },
      setupCustomer: 'cus_quote',
      quoteId: 'quote-1',
      token: 'abc',
      stripeCustomerId: 'cus_quote',
    })).toBe(true)

    expect(stripeSetupVerified({
      status: 'succeeded',
      metadata: { kind: 'quote_setup', quoteId: 'quote-1' },
      setupCustomer: 'cus_quote',
      quoteId: 'quote-1',
      token: 'abc',
      stripeCustomerId: 'cus_quote',
    })).toBe(false)

    expect(stripeSetupVerified({
      status: 'succeeded',
      metadata: { kind: 'quote_setup', token: 'abc' },
      setupCustomer: 'cus_quote',
      quoteId: 'quote-1',
      token: 'abc',
      stripeCustomerId: 'cus_quote',
    })).toBe(false)

    expect(stripeSetupVerified({
      status: 'succeeded',
      metadata: { kind: 'quote_setup', quoteId: 'quote-1', token: 'abc' },
      setupCustomer: 'cus_other',
      quoteId: 'quote-1',
      token: 'abc',
      stripeCustomerId: 'cus_quote',
    })).toBe(false)

    expect(quoteStripeMetadataMatches({
      metadata: { kind: 'quote_setup', quoteId: 'quote-1', token: 'abc' },
      quoteId: 'quote-1',
      token: 'abc',
      kind: 'quote_setup',
    })).toBe(true)
    expect(quoteStripeCustomerMatches('cus_quote', 'cus_quote')).toBe(true)
    expect(quoteStripeCustomerMatches('cus_other', 'cus_quote')).toBe(false)
  })
})

describe('quote Stripe intent creation', () => {
  const source = readFileSync('lib/quote-payments.ts', 'utf8')

  it('always sets quote, token, and customer on SetupIntents and deposit PaymentIntents', () => {
    expect(source).toContain("kind: 'quote_setup'")
    expect(source).toContain("kind: 'quote_deposit'")
    expect(source).toContain('customer: stripeCustomerId')
    expect(source).toContain('quoteId: loaded.raw.id')
    expect(source).toContain('customer_id: loaded.customer.id')
    expect(source).toContain('customerId: loaded.customer.id')
    expect(source).toContain('token,')
    expect(source).toContain('stripeSetupVerified')
    expect(source).toContain('quoteStripeCustomerMatches(setupIntent.customer, loaded.customer.stripe_customer_id)')
  })
})

describe('quotes migration', () => {
  const sql = readFileSync('supabase/migrations/20261230_quotes.sql', 'utf8')

  it('is ordered after the Pro migration and does not repeat default privileges', () => {
    expect(sql).toContain('20261229_servaia_pro.sql')
    expect(sql).toContain('create table if not exists public.quotes')
    expect(sql).toContain('QUOTE_LOCKED')
    expect(sql).toContain('grant select on public.quotes, public.quote_line_items to authenticated')
    expect(sql).not.toContain('alter default privileges')
    expect(sql).not.toContain('grant all on all tables')
  })
})
