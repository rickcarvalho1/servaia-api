import crypto from 'crypto'
import type Stripe from 'stripe'
import { createAdminClient } from '@/lib/supabase/server'
import { appUrl, getCompanyPlan } from '@/lib/company'
import { calculateApplicationFeeCents, centsToDollars } from '@/lib/fees'
import { getStripe } from '@/lib/payments'
import { sendEmail } from '@/lib/notifications'
import { chargeAccepted, chargeCustomerOnFile } from '@/lib/charges'
import { enqueueFailedPayment } from '@/lib/after-charge'
import {
  canApproveQuote,
  canDeclineQuote,
  completionChargeCents,
  isQuoteTokenFormat,
  publicQuotePayload,
  quoteChargeKey,
  quoteExpiryDate,
  quoteLinkState,
  remainingForQuote,
  quoteStripeCustomerMatches,
  quoteStripeMetadataMatches,
  shouldCreateJobFromQuote,
  stripeDepositVerified,
  stripeSetupVerified,
  QUOTE_TOKEN_BYTES,
  type QuoteRecord,
} from '@/lib/quotes'

type Admin = ReturnType<typeof createAdminClient>

export function newQuoteToken(): string {
  return crypto.randomBytes(QUOTE_TOKEN_BYTES).toString('hex')
}

export async function loadQuoteById(admin: Admin, quoteId: string, businessId?: string) {
  let query = admin
    .from('quotes')
    .select('*, quote_line_items(*), customers(id, full_name, name, email, phone, business_id, stripe_customer_id, stripe_payment_method, card_status, card_brand, card_last4, payment_method_type)')
    .eq('id', quoteId)
  if (businessId) query = query.eq('business_id', businessId)
  const { data } = await query.maybeSingle()
  return data
}

export async function loadQuoteByToken(admin: Admin, token: string) {
  if (!isQuoteTokenFormat(token)) return null
  const { data } = await admin
    .from('quotes')
    .select('*, quote_line_items(*), customers(id, full_name, name, email, phone, business_id, stripe_customer_id, stripe_payment_method, card_status, card_brand, card_last4, payment_method_type), service_companies(id, name, company_name, stripe_account_id, stripe_connect_status, plan, subscription_status, pro_current_period_end)')
    .eq('token', token)
    .maybeSingle()
  return data
}

export async function expireQuoteIfNeeded<T extends { id: string; status: string; token_expires_at?: string | null }>(
  admin: Admin,
  quote: T,
): Promise<T> {
  if (quoteLinkState(quote) !== 'expired' || quote.status === 'expired') return quote
  if (quote.status === 'sent') {
    await admin.from('quotes').update({ status: 'expired' }).eq('id', quote.id).eq('status', 'sent')
    return { ...quote, status: 'expired' }
  }
  return quote
}

function customerNameOf(customer: { full_name?: string | null; name?: string | null } | null | undefined) {
  return customer?.full_name || customer?.name || 'Customer'
}

function businessNameOf(company: { company_name?: string | null; name?: string | null } | null | undefined) {
  return company?.company_name || company?.name || 'Your service provider'
}

async function quotePayoutsReady(company: { id?: string | null; stripe_account_id?: string | null; stripe_connect_status?: string | null } | null | undefined) {
  try {
    const { refreshPayoutGate } = await import('@/lib/payouts-server')
    return (await refreshPayoutGate(company || {})).ok
  } catch {
    return false
  }
}

function cardLabelOf(customer: { card_brand?: string | null; card_last4?: string | null } | null | undefined) {
  if (customer?.card_brand && customer?.card_last4) {
    return `${customer.card_brand} ending in ${customer.card_last4}`
  }
  return null
}

export async function publicQuoteResponse(admin: Admin, token: string) {
  const quote = await loadQuoteByToken(admin, token)
  if (!quote) {
    return { ok: false as const, state: 'invalid' as const, status: 404, error: 'This quote link is invalid.' }
  }

  const current = await expireQuoteIfNeeded(admin, quote)
  const state = quoteLinkState(current)
  const customer = Array.isArray(quote.customers) ? quote.customers[0] : quote.customers
  const company = Array.isArray(quote.service_companies) ? quote.service_companies[0] : quote.service_companies
  const lines = [...(quote.quote_line_items || [])].sort(
    (a: { sort_order?: number }, b: { sort_order?: number }) => (a.sort_order || 0) - (b.sort_order || 0),
  )

  if (state !== 'ready' && state !== 'approved') {
    return {
      ok: false as const,
      state,
      status: state === 'invalid' ? 404 : 409,
      error:
        state === 'expired'
          ? 'This quote link has expired. Ask the business to send a new quote.'
          : state === 'declined'
            ? 'This quote was declined.'
            : 'This quote link is invalid.',
      quote: publicQuotePayload({
        quote: current as QuoteRecord,
        lines,
        businessName: businessNameOf(company),
        customerName: customerNameOf(customer),
      }),
    }
  }

  return {
    ok: true as const,
    state,
    quote: publicQuotePayload({
      quote: current as QuoteRecord,
      lines,
      businessName: businessNameOf(company),
      customerName: customerNameOf(customer),
      cardOnFile: Boolean(customer?.stripe_payment_method && (customer?.card_status === 'active' || customer?.card_status === 'authorized' || customer?.card_status === 'saved')),
      cardLabel: cardLabelOf(customer),
      payoutsReady: await quotePayoutsReady(company),
      hasPhone: Boolean(customer?.phone),
    }),
    raw: current,
    customer,
    company,
  }
}

async function ensureStripeCustomer(admin: Admin, customer: {
  id: string
  full_name?: string | null
  name?: string | null
  email?: string | null
  stripe_customer_id?: string | null
}) {
  if (customer.stripe_customer_id) return customer.stripe_customer_id
  const stripeCustomer = await getStripe().customers.create({
    name: customerNameOf(customer),
    email: customer.email ?? undefined,
    metadata: { supabase_customer_id: customer.id },
  })
  await admin.from('customers').update({ stripe_customer_id: stripeCustomer.id }).eq('id', customer.id)
  return stripeCustomer.id
}

export async function saveQuotePaymentMethod(admin: Admin, customerId: string, paymentMethodId: string) {
  const stripe = getStripe()
  const paymentMethod = await stripe.paymentMethods.retrieve(paymentMethodId)
  if (paymentMethod.type !== 'card') {
    throw new Error('Quotes currently save a card for later charges')
  }

  const stripeCustomerId =
    typeof paymentMethod.customer === 'string'
      ? paymentMethod.customer
      : paymentMethod.customer?.id

  await admin
    .from('customers')
    .update({
      stripe_customer_id: stripeCustomerId || undefined,
      stripe_payment_method: paymentMethodId,
      card_status: 'active',
      payment_method: 'card',
      payment_method_type: 'card',
      card_brand: paymentMethod.card?.brand ?? null,
      card_last4: paymentMethod.card?.last4 ?? null,
      payment_method_status: 'active',
    })
    .eq('id', customerId)
}

export async function createQuoteSetupIntent(admin: Admin, token: string) {
  const loaded = await publicQuoteResponse(admin, token)
  if (!loaded.ok) return loaded
  if (loaded.state === 'approved') {
    return { ok: false as const, state: 'approved' as const, status: 409, error: 'This quote is already approved.' }
  }
  if (!canApproveQuote(loaded.state)) {
    return { ok: false as const, state: loaded.state, status: 409, error: 'This quote cannot be approved.' }
  }
  const { refreshPayoutGate } = await import('@/lib/payouts-server')
  if ((loaded.raw.deposit_cents || 0) > 0 && (await refreshPayoutGate(loaded.company || {})).ok) {
    return { ok: false as const, state: loaded.state, status: 400, error: 'This quote requires a deposit payment.' }
  }

  const { localPreviewEnabled } = await import('@/lib/local-preview')
  if (localPreviewEnabled()) {
    return { ok: true as const, clientSecret: 'preview', setupIntentId: 'preview', preview: true }
  }

  const stripeCustomerId = await ensureStripeCustomer(admin, loaded.customer)
  const setupIntent = await getStripe().setupIntents.create(
    {
      customer: stripeCustomerId,
      payment_method_types: ['card'],
      usage: 'off_session',
      metadata: {
        kind: 'quote_setup',
        quoteId: loaded.raw.id,
        customer_id: loaded.customer.id,
        token,
      },
    },
    { idempotencyKey: quoteChargeKey('setup', loaded.raw.id) },
  )

  await admin.from('quotes').update({ setup_intent_id: setupIntent.id }).eq('id', loaded.raw.id)

  return {
    ok: true as const,
    clientSecret: setupIntent.client_secret,
    setupIntentId: setupIntent.id,
  }
}

export async function createQuoteDepositIntent(admin: Admin, token: string, consent: boolean) {
  if (!consent) {
    return { ok: false as const, status: 400, error: 'Consent is required before paying a deposit.' }
  }

  const loaded = await publicQuoteResponse(admin, token)
  if (!loaded.ok) return loaded
  if (loaded.state === 'approved') {
    return { ok: true as const, alreadyApproved: true, quote: loaded.quote }
  }
  if (!canApproveQuote(loaded.state)) {
    return { ok: false as const, state: loaded.state, status: 409, error: 'This quote cannot accept a deposit.' }
  }
  if ((loaded.raw.deposit_cents || 0) <= 0) {
    return { ok: false as const, status: 400, error: 'This quote does not require a deposit.' }
  }
  if (loaded.raw.deposit_status === 'paid') {
    const approved = await approveQuoteAndCreateJob(admin, loaded.raw.id)
    return { ...approved, alreadyPaid: true }
  }

  const company = loaded.company
  const { payoutErrorBody } = await import('@/lib/payouts')
  const { refreshPayoutGate } = await import('@/lib/payouts-server')
  const depositGate = await refreshPayoutGate(company || {})
  if (!depositGate.ok) {
    return { ok: false as const, status: 409, error: 'Save a card to approve. The deposit will be collected when payouts are ready.', code: depositGate.code, holdDeposit: true }
  }

  const stripeCustomerId = await ensureStripeCustomer(admin, loaded.customer)
  const depositCents = loaded.raw.deposit_cents
  const paymentIntent = await getStripe().paymentIntents.create(
    {
      amount: depositCents,
      currency: 'usd',
      customer: stripeCustomerId,
      setup_future_usage: 'off_session',
      payment_method_types: ['card'],
      description: `${businessNameOf(company)} quote deposit`,
      transfer_data: { destination: company.stripe_account_id },
      application_fee_amount: calculateApplicationFeeCents(depositCents),
      metadata: {
        platform: 'servaia',
        kind: 'quote_deposit',
        quoteId: loaded.raw.id,
        customerId: loaded.customer.id,
        businessId: loaded.raw.business_id,
        token,
        jobAmountCents: String(depositCents),
        surchargeAmountCents: '0',
      },
    },
    { idempotencyKey: quoteChargeKey('deposit', loaded.raw.id) },
  )

  await admin
    .from('quotes')
    .update({
      deposit_status: 'pending',
      deposit_payment_intent_id: paymentIntent.id,
      consent_at: new Date().toISOString(),
    })
    .eq('id', loaded.raw.id)
    .in('status', ['sent'])

  return {
    ok: true as const,
    clientSecret: paymentIntent.client_secret,
    paymentIntentId: paymentIntent.id,
    depositCents,
  }
}

export async function retrieveVerifiedPaymentIntent(paymentIntentId: string) {
  return getStripe().paymentIntents.retrieve(paymentIntentId)
}

export async function retrieveVerifiedSetupIntent(setupIntentId: string) {
  return getStripe().setupIntents.retrieve(setupIntentId, { expand: ['payment_method'] })
}

export async function applyVerifiedQuoteDeposit(admin: Admin, paymentIntent: Stripe.PaymentIntent, token?: string | null) {
  const quoteId = paymentIntent.metadata?.quoteId
  if (!quoteId) return { ok: false as const, error: 'Deposit is missing quote metadata' }

  const { data: quote } = await admin.from('quotes').select('*').eq('id', quoteId).maybeSingle()
  if (!quote) return { ok: false as const, error: 'Quote not found' }
  if (!quote.token || (token && token !== quote.token)) {
    return { ok: false as const, error: 'Deposit does not match this quote' }
  }

  const { data: customer } = await admin
    .from('customers')
    .select('id, stripe_customer_id')
    .eq('id', quote.customer_id)
    .maybeSingle()

  const verified = stripeDepositVerified({
    status: paymentIntent.status,
    amount: paymentIntent.amount,
    metadata: paymentIntent.metadata as Record<string, string>,
    paymentCustomer: paymentIntent.customer,
    quoteId: quote.id,
    depositCents: quote.deposit_cents,
    token: token || quote.token,
    stripeCustomerId: customer?.stripe_customer_id,
  })

  if (!verified) {
    if (paymentIntent.status === 'requires_action' || paymentIntent.status === 'requires_confirmation') {
      return { ok: false as const, needsAction: true, error: 'This card needs authentication before the deposit can be marked paid.' }
    }
    if (paymentIntent.status === 'requires_payment_method' || paymentIntent.status === 'canceled') {
      await admin.from('quotes').update({ deposit_status: 'failed' }).eq('id', quote.id).neq('deposit_status', 'paid')
      return { ok: false as const, error: 'The deposit payment failed. Try another card.' }
    }
    return { ok: false as const, error: 'The deposit is not confirmed by Stripe yet.' }
  }

  const paymentMethodId =
    typeof paymentIntent.payment_method === 'string'
      ? paymentIntent.payment_method
      : paymentIntent.payment_method?.id

  if (paymentMethodId) {
    await saveQuotePaymentMethod(admin, quote.customer_id, paymentMethodId)
  }

  if (quote.deposit_status !== 'paid') {
    await admin
      .from('quotes')
      .update({
        deposit_status: 'paid',
        deposit_payment_intent_id: paymentIntent.id,
        deposit_paid_at: new Date().toISOString(),
      })
      .eq('id', quote.id)
      .neq('deposit_status', 'paid')

    try {
      const { sendCustomerReceipt, recordOwnerActivity } = await import('@/lib/receipts')
      await sendCustomerReceipt({
        businessId: quote.business_id,
        customerId: quote.customer_id,
        paymentId: quote.id,
        kind: 'card',
        amount: centsToDollars(quote.deposit_cents || paymentIntent.amount),
        services: 'Quote deposit',
        date: (await import('@/lib/timezone')).formatBusinessDate(new Date(), (await import('@/lib/timezone')).resolveTimeZone((await admin.from('service_companies').select('timezone').eq('id', quote.business_id).maybeSingle()).data?.timezone)),
      })
      await recordOwnerActivity({
        businessId: quote.business_id,
        paymentId: quote.id,
        kind: 'paid',
        label: 'Quote deposit',
        amount: Number(centsToDollars(quote.deposit_cents || paymentIntent.amount)),
      })
    } catch (err) {
      console.error('Deposit receipt failed', err)
    }
  }

  return approveQuoteAndCreateJob(admin, quote.id)
}

export async function approveQuoteWithSavedCard(admin: Admin, params: {
  token: string
  setupIntentId?: string | null
  consent: boolean
  smsOptIn?: boolean
  smsPhone?: string | null
}) {
  if (!params.consent) {
    return { ok: false as const, status: 400, error: 'Consent is required to approve this quote.' }
  }

  const loaded = await publicQuoteResponse(admin, params.token)
  if (!loaded.ok) return loaded
  if (loaded.state === 'approved') {
    const job = await approveQuoteAndCreateJob(admin, loaded.raw.id)
    return { ...job, alreadyApproved: true }
  }
  if (!canApproveQuote(loaded.state)) {
    return { ok: false as const, state: loaded.state, status: 409, error: 'This quote cannot be approved.' }
  }
  const { refreshPayoutGate } = await import('@/lib/payouts-server')
  const depositReady = (await refreshPayoutGate(loaded.company || {})).ok
  if ((loaded.raw.deposit_cents || 0) > 0 && loaded.raw.deposit_status !== 'paid' && depositReady) {
    return { ok: false as const, status: 400, error: 'Pay the deposit to approve this quote.' }
  }

  if (params.setupIntentId) {
    const setupIntent = await retrieveVerifiedSetupIntent(params.setupIntentId)
    if (!quoteStripeMetadataMatches({
      metadata: setupIntent.metadata as Record<string, string>,
      quoteId: loaded.raw.id,
      token: params.token,
      kind: 'quote_setup',
    })) {
      return { ok: false as const, status: 403, error: 'Card setup does not match this quote.' }
    }
    if (!quoteStripeCustomerMatches(setupIntent.customer, loaded.customer.stripe_customer_id)) {
      return { ok: false as const, status: 403, error: 'Card setup does not match this customer.' }
    }
    if (setupIntent.status !== 'succeeded') {
      if (setupIntent.status === 'requires_action') {
        return { ok: false as const, status: 402, needsAction: true, error: 'This card needs authentication before it can be saved.' }
      }
      return { ok: false as const, status: 402, error: 'The card could not be saved. Try another card.' }
    }
    if (!stripeSetupVerified({
      status: setupIntent.status,
      metadata: setupIntent.metadata as Record<string, string>,
      setupCustomer: setupIntent.customer,
      quoteId: loaded.raw.id,
      token: params.token,
      stripeCustomerId: loaded.customer.stripe_customer_id,
    })) {
      return { ok: false as const, status: 403, error: 'Card setup does not match this quote.' }
    }
    const paymentMethodId =
      typeof setupIntent.payment_method === 'string'
        ? setupIntent.payment_method
        : setupIntent.payment_method?.id
    if (!paymentMethodId) {
      return { ok: false as const, status: 400, error: 'No payment method was saved.' }
    }
    await saveQuotePaymentMethod(admin, loaded.customer.id, paymentMethodId)
  } else if (!loaded.customer.stripe_payment_method) {
    return { ok: false as const, status: 400, error: 'Save a card to approve this quote.' }
  }

  await admin
    .from('quotes')
    .update({ consent_at: new Date().toISOString() })
    .eq('id', loaded.raw.id)

  if (params.smsOptIn) {
    const { recordSmsOptIn } = await import('@/lib/sms-opt-in-server')
    await recordSmsOptIn({
      customerId: loaded.customer.id,
      source: 'quote',
      smsOptIn: true,
      phone: params.smsPhone,
      businessName: businessNameOf(loaded.company),
    })
  }

  if ((loaded.raw.deposit_cents || 0) > 0 && loaded.raw.deposit_status !== 'paid' && !depositReady) {
    await admin.from('quotes').update({ deposit_status: 'pending' }).eq('id', loaded.raw.id)
    const { notifyOwnerPayoutsNeeded } = await import('@/lib/payouts-server')
    await notifyOwnerPayoutsNeeded(loaded.raw.business_id, 'A quote was approved, but the deposit is held until payouts are connected.')
  }

  return approveQuoteAndCreateJob(admin, loaded.raw.id)
}

export async function declineQuoteByToken(admin: Admin, token: string) {
  const loaded = await publicQuoteResponse(admin, token)
  if (!loaded.ok && loaded.state === 'declined') {
    return { ok: true as const, alreadyDeclined: true }
  }
  if (!loaded.ok) return loaded
  if (loaded.state === 'approved') {
    return { ok: false as const, status: 409, error: 'This quote is already approved and cannot be declined.' }
  }
  if (!canDeclineQuote(loaded.state)) {
    return { ok: false as const, status: 409, error: 'This quote cannot be declined.' }
  }

  await admin
    .from('quotes')
    .update({ status: 'declined', declined_at: new Date().toISOString() })
    .eq('id', loaded.raw.id)
    .eq('status', 'sent')

  return { ok: true as const }
}

export async function approveQuoteAndCreateJob(admin: Admin, quoteId: string) {
  const { data: quote } = await admin
    .from('quotes')
    .select('*, quote_line_items(*)')
    .eq('id', quoteId)
    .maybeSingle()

  if (!quote) return { ok: false as const, status: 404, error: 'Quote not found' }

  if (quote.status !== 'approved') {
    const { data: updated } = await admin
      .from('quotes')
      .update({
        status: 'approved',
        approved_at: new Date().toISOString(),
      })
      .eq('id', quoteId)
      .eq('status', 'sent')
      .select()
      .maybeSingle()

    if (!updated) {
      const { data: latest } = await admin.from('quotes').select('*').eq('id', quoteId).maybeSingle()
      if (latest?.status !== 'approved') {
        return { ok: false as const, status: 409, error: 'This quote could not be approved.' }
      }
    }
  }

  const job = await ensureJobForApprovedQuote(admin, quoteId)
  return { ok: true as const, quoteId, jobId: job.jobId, alreadyHadJob: job.alreadyHadJob }
}

export async function ensureJobForApprovedQuote(admin: Admin, quoteId: string) {
  const { data: quote } = await admin
    .from('quotes')
    .select('*, quote_line_items(*)')
    .eq('id', quoteId)
    .maybeSingle()

  if (!quote) return { jobId: null as string | null, alreadyHadJob: false }
  if (quote.job_id) return { jobId: quote.job_id as string, alreadyHadJob: true }

  const { data: existingByQuote } = await admin
    .from('payments')
    .select('id')
    .eq('quote_id', quoteId)
    .maybeSingle()
  if (existingByQuote?.id) {
    await admin.from('quotes').update({ job_id: existingByQuote.id }).eq('id', quoteId).is('job_id', null)
    return { jobId: existingByQuote.id as string, alreadyHadJob: true }
  }

  if (!shouldCreateJobFromQuote({ status: quote.status === 'approved' ? 'approved' : quote.status, job_id: quote.job_id }) && quote.status !== 'approved') {
    const { data: latest } = await admin.from('quotes').select('status, job_id').eq('id', quoteId).maybeSingle()
    if (latest?.job_id) return { jobId: latest.job_id as string, alreadyHadJob: true }
    if (latest?.status !== 'approved') return { jobId: null, alreadyHadJob: false }
  }

  const { data: job, error } = await admin
    .from('payments')
    .insert({
      business_id: quote.business_id,
      customer_id: quote.customer_id,
      quote_id: quote.id,
      amount: 0,
      surcharge_amount: 0,
      payment_status: quote.deposit_status === 'paid' ? 'deposit_paid' : 'pending',
      job_status: 'scheduled',
      notes: quote.notes || null,
      source: 'quote',
      source_id: quote.id,
      sms_sent: false,
      email_sent: false,
    })
    .select()
    .single()

  if (error || !job) {
    const { data: raced } = await admin.from('payments').select('id').eq('quote_id', quoteId).maybeSingle()
    if (raced?.id) {
      await admin.from('quotes').update({ job_id: raced.id }).eq('id', quoteId).is('job_id', null)
      return { jobId: raced.id as string, alreadyHadJob: true }
    }
    throw new Error(error?.message || 'Failed to create job from quote')
  }

  const lines = quote.quote_line_items || []
  if (lines.length) {
    await admin.from('job_services').insert(
      lines.map((line: { description: string; quantity: number; unit_price_cents: number }) => ({
        job_id: job.id,
        service_id: null,
        name: Number(line.quantity) === 1 ? line.description : `${line.description} × ${line.quantity}`,
        price_charged: parseFloat(centsToDollars(Math.round(Number(line.quantity) * line.unit_price_cents))),
        is_custom: true,
      })),
    )
  }

  const { data: locked } = await admin
    .from('quotes')
    .update({ job_id: job.id })
    .eq('id', quoteId)
    .is('job_id', null)
    .select('job_id')
    .maybeSingle()

  if (!locked) {
    const { data: latest } = await admin.from('quotes').select('job_id').eq('id', quoteId).maybeSingle()
    if (latest?.job_id && latest.job_id !== job.id) {
      await admin.from('payments').delete().eq('id', job.id).eq('quote_id', quoteId)
      return { jobId: latest.job_id as string, alreadyHadJob: true }
    }
  }

  return { jobId: job.id as string, alreadyHadJob: false }
}

export async function loadQuoteForJob(admin: Admin, job: { id: string; quote_id?: string | null; source?: string | null; source_id?: string | null }) {
  if (job.quote_id) {
    const { data } = await admin.from('quotes').select('*').eq('id', job.quote_id).maybeSingle()
    if (data) return data
  }
  const { data } = await admin.from('quotes').select('*').eq('job_id', job.id).maybeSingle()
  return data
}

export async function chargeQuoteJobBalance(params: {
  admin: Admin
  job: any
  customer: any
  company: any
  crewMember?: string | null
}) {
  const quote = await loadQuoteForJob(params.admin, params.job)
  const fallbackTotal = (params.job.job_services || []).reduce(
    (sum: number, line: { price_charged?: number | string }) => sum + Math.round(parseFloat(String(line.price_charged || 0)) * 100),
    0,
  )
  const chargeCents = completionChargeCents(quote, fallbackTotal)

  if (chargeCents <= 0) {
    const totalCents = quote?.total_cents || fallbackTotal
    await params.admin
      .from('payments')
      .update({
        job_status: 'completed',
        payment_status: 'charged',
        amount: parseFloat(centsToDollars(totalCents)),
        crew_member: params.crewMember || params.job.crew_member || null,
        completed_at: new Date().toISOString(),
        stripe_charge_id: quote?.deposit_payment_intent_id || params.job.stripe_charge_id || null,
      })
      .eq('id', params.job.id)

    return {
      ok: true as const,
      charged: false,
      amountCents: 0,
      totalCents,
      paymentIntentId: quote?.deposit_payment_intent_id || null,
    }
  }

  const { cardChargeBlocked } = await import('@/lib/offline-payments')
  const blocked = cardChargeBlocked(params.job)
  if (blocked) {
    return { ok: false as const, status: 409, error: blocked }
  }

  if (!params.customer.stripe_customer_id || !params.customer.stripe_payment_method) {
    return { ok: false as const, status: 402, error: 'Customer has no card on file' }
  }
  const { payoutErrorBody, chargeCompanyFields } = await import('@/lib/payouts')
  const { refreshPayoutGate } = await import('@/lib/payouts-server')
  const balanceGate = await refreshPayoutGate(params.company || {})
  if (!balanceGate.ok) {
    return { ok: false as const, status: 409, ...payoutErrorBody(balanceGate) }
  }

  try {
    const charged = await chargeCustomerOnFile({
      customer: params.customer,
      company: chargeCompanyFields(params.company, params.job.business_id),
      jobAmountCents: chargeCents,
      description: `${params.company.name || 'Servaia'}: remaining quote balance`,
      idempotencyKey: quoteChargeKey('balance', params.job.id),
      metadata: {
        kind: 'quote_balance',
        jobId: params.job.id,
        quoteId: quote?.id || '',
        customerId: params.customer.id,
        businessId: params.job.business_id,
        businessName: params.company.name || '',
        crewMember: params.crewMember || '',
      },
    })

    if (!chargeAccepted(charged.paymentIntent.status)) {
      await params.admin
        .from('payments')
        .update({ payment_status: 'failed', stripe_charge_id: charged.paymentIntent.id })
        .eq('id', params.job.id)
      await enqueueFailedPayment({
        businessId: params.job.business_id,
        customerId: params.customer.id,
        paymentId: params.job.id,
        source: 'quote',
        sourceId: quote?.id || params.job.id,
        amountCents: charged.breakdown.chargeAmountCents,
        description: 'Remaining quote balance',
        errorMessage: charged.paymentIntent.status,
      })
      const needsAction = charged.paymentIntent.status === 'requires_action'
      return {
        ok: false as const,
        status: 402,
        error: needsAction
          ? 'The card needs authentication. Ask the customer to update the card on file.'
          : 'Payment failed',
        paymentStatus: charged.paymentIntent.status,
      }
    }

    const totalCents = quote?.total_cents || fallbackTotal
    await params.admin
      .from('payments')
      .update({
        job_status: 'completed',
        payment_status: charged.paymentIntent.status === 'processing' ? 'processing' : 'charged',
        amount: parseFloat(centsToDollars(totalCents)),
        stripe_charge_id: charged.paymentIntent.id,
        stripe_payment_intent_id: charged.paymentIntent.id,
        payment_method_type: charged.breakdown.method,
        crew_member: params.crewMember || params.job.crew_member || null,
        completed_at: new Date().toISOString(),
        source: 'quote',
        source_id: quote?.id || params.job.source_id || null,
        quote_id: quote?.id || params.job.quote_id || null,
      })
      .eq('id', params.job.id)

    return {
      ok: true as const,
      charged: true,
      amountCents: chargeCents,
      totalCents,
      paymentIntentId: charged.paymentIntent.id,
      paymentStatus: charged.paymentIntent.status,
      breakdown: charged.breakdown,
    }
  } catch (err: any) {
    await params.admin.from('payments').update({ payment_status: 'failed' }).eq('id', params.job.id)
    await enqueueFailedPayment({
      businessId: params.job.business_id,
      customerId: params.customer.id,
      paymentId: params.job.id,
      source: 'quote',
      sourceId: quote?.id || params.job.id,
      amountCents: chargeCents,
      description: 'Remaining quote balance',
      errorMessage: err.message || 'Payment failed',
    })
    if (err.code === 'authentication_required' || err.type === 'StripeCardError') {
      return {
        ok: false as const,
        status: 402,
        error: err.code === 'authentication_required'
          ? 'The card needs authentication. Ask the customer to update the card on file.'
          : `Card declined: ${err.message}`,
      }
    }
    throw err
  }
}

export async function refundQuoteDeposit(admin: Admin, quoteId: string, businessId: string) {
  const { data: quote } = await admin
    .from('quotes')
    .select('*')
    .eq('id', quoteId)
    .eq('business_id', businessId)
    .maybeSingle()

  if (!quote) return { ok: false as const, status: 404, error: 'Quote not found' }
  if (quote.deposit_status === 'refunded') {
    return { ok: true as const, alreadyRefunded: true }
  }
  if (quote.deposit_status !== 'paid' || !quote.deposit_payment_intent_id) {
    return { ok: false as const, status: 400, error: 'There is no paid deposit to refund.' }
  }

  const refund = await getStripe().refunds.create(
    {
      payment_intent: quote.deposit_payment_intent_id,
      reverse_transfer: true,
      refund_application_fee: false,
    },
    { idempotencyKey: quoteChargeKey('refund-deposit', quote.id) },
  )

  if (refund.status !== 'succeeded' && refund.status !== 'pending') {
    return { ok: false as const, status: 400, error: 'Deposit refund failed' }
  }

  await admin
    .from('quotes')
    .update({
      deposit_status: 'refunded',
      deposit_refund_id: refund.id,
    })
    .eq('id', quote.id)

  if (quote.job_id) {
    await admin
      .from('payments')
      .update({ payment_status: 'pending' })
      .eq('id', quote.job_id)
      .eq('job_status', 'scheduled')
  }

  return { ok: true as const, refundId: refund.id }
}

export async function sendQuoteLink(params: {
  quoteId: string
  businessId: string
}) {
  const admin = createAdminClient()
  const quote = await loadQuoteById(admin, params.quoteId, params.businessId)
  if (!quote) return { ok: false as const, status: 404, error: 'Quote not found' }
  if (quote.status === 'approved' || quote.status === 'declined') {
    return { ok: false as const, status: 409, error: 'This quote can no longer be sent.' }
  }
  if (quote.status === 'expired') {
    return { ok: false as const, status: 409, error: 'This quote has expired. Create a new quote.' }
  }

  const customer = Array.isArray(quote.customers) ? quote.customers[0] : quote.customers
  if (!customer?.email && !customer?.phone) {
    return { ok: false as const, status: 400, error: 'Add an email so you can send the quote. You can also copy the link after it is created.' }
  }

  const company = await getCompanyPlan(params.businessId)
  const token = quote.token && quote.status === 'sent' ? quote.token : newQuoteToken()
  const expiresAt = quoteExpiryDate()
  const quoteUrl = `${appUrl()}/quote/${token}`

  const { error } = await admin
    .from('quotes')
    .update({
      token,
      token_expires_at: expiresAt.toISOString(),
      status: 'sent',
      sent_at: new Date().toISOString(),
    })
    .eq('id', quote.id)
    .eq('business_id', params.businessId)
    .in('status', ['draft', 'sent'])

  if (error) {
    return { ok: false as const, status: 500, error: 'Failed to prepare the quote link' }
  }

  const customerName = customerNameOf(customer)
  const businessName = businessNameOf(company)
  const total = centsToDollars(quote.total_cents)
  const smsSent = false
  let emailSent = false

  // Quote links are not covered by the card-save text opt-in, so they are never sent by Twilio.
  if (customer.email) {
    const email = await sendEmail({
      to: customer.email,
      subject: `${businessName} sent you a quote for $${total}`,
      html: `
        <div style="font-family:ui-sans-serif,system-ui,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;">
          <p>Hi ${customerName},</p>
          <p><strong>${businessName}</strong> sent you a quote for <strong>$${total}</strong>.</p>
          <p>Open the secure link to review the quote, approve it, and save a card. You are charged the remaining balance only after the work is marked complete.</p>
          <p><a href="${quoteUrl}" style="display:inline-block;background:#0E1117;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700;">Review quote</a></p>
          <p style="color:#6B7490;font-size:13px;">This link expires in 14 days. Payouts to the business take about 2 business days.</p>
        </div>
      `,
    })
    emailSent = email.success
  }

  return {
    ok: true as const,
    quoteUrl,
    smsSent,
    emailSent,
    expiresAt: expiresAt.toISOString(),
  }
}

export async function confirmQuoteDepositFromClient(admin: Admin, token: string, paymentIntentId: string, sms?: { smsOptIn?: boolean; smsPhone?: string | null }) {
  const loaded = await publicQuoteResponse(admin, token)
  if (!loaded.ok) {
    const quote = await loadQuoteByToken(admin, token)
    if (!quote || quote.status !== 'approved') return loaded
  }

  const paymentIntent = await retrieveVerifiedPaymentIntent(paymentIntentId)
  const quote = loaded.ok ? loaded.raw : await loadQuoteByToken(admin, token)
  const customer = loaded.ok
    ? loaded.customer
    : quote
      ? (Array.isArray(quote.customers) ? quote.customers[0] : quote.customers)
      : null
  if (!quote || !customer) {
    return { ok: false as const, status: 404, error: 'This quote link is invalid.' }
  }
  if (!quoteStripeMetadataMatches({
    metadata: paymentIntent.metadata as Record<string, string>,
    quoteId: quote.id,
    token,
    kind: 'quote_deposit',
  })) {
    return { ok: false as const, status: 403, error: 'Deposit does not match this quote.' }
  }
  if (!quoteStripeCustomerMatches(paymentIntent.customer, customer.stripe_customer_id)) {
    return { ok: false as const, status: 403, error: 'Deposit does not match this customer.' }
  }

  const applied = await applyVerifiedQuoteDeposit(admin, paymentIntent, token)
  if (!applied.ok) {
    return { ...applied, status: 402 }
  }
  if (sms?.smsOptIn && customer.id) {
    const company = loaded.ok ? loaded.company : null
    const { recordSmsOptIn } = await import('@/lib/sms-opt-in-server')
    await recordSmsOptIn({
      customerId: customer.id,
      source: 'quote',
      smsOptIn: true,
      phone: sms.smsPhone,
      businessName: businessNameOf(company),
    })
  }
  return applied
}

export async function collectHeldQuoteDeposits(businessId: string) {
  const admin = createAdminClient()
  const company = await getCompanyPlan(businessId)
  const { refreshPayoutGate } = await import('@/lib/payouts-server')
  if (!(await refreshPayoutGate(company || {})).ok || !company?.stripe_account_id) return { charged: 0 }
  const { localPreviewEnabled } = await import('@/lib/local-preview')
  if (localPreviewEnabled()) return { charged: 0 }
  const { data: quotes } = await admin
    .from('quotes')
    .select('id, token, deposit_cents, deposit_status, customer_id, customers(id, stripe_customer_id, stripe_payment_method, payment_method_type)')
    .eq('business_id', businessId)
    .eq('deposit_status', 'pending')
    .gt('deposit_cents', 0)
  let charged = 0
  for (const quote of quotes || []) {
    const customer = Array.isArray(quote.customers) ? quote.customers[0] : quote.customers
    if (!customer?.stripe_customer_id || !customer?.stripe_payment_method) continue
    try {
      const result = await chargeCustomerOnFile({
        customer,
        company,
        jobAmountCents: quote.deposit_cents,
        description: `${company.name || 'Servaia'}: quote deposit`,
        idempotencyKey: quoteChargeKey('deposit', quote.id),
        metadata: { kind: 'quote_deposit', quoteId: quote.id, businessId, customerId: customer.id },
      })
      if (!chargeAccepted(result.paymentIntent.status)) continue
      await admin.from('quotes').update({
        deposit_status: 'paid',
        deposit_payment_intent_id: result.paymentIntent.id,
      }).eq('id', quote.id)
      charged += 1
    } catch (err) {
      console.error('Held quote deposit failed', quote.id, err)
    }
  }
  return { charged }
}

export { remainingForQuote }
