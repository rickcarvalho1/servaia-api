import { createAdminClient } from '@/lib/supabase/server'
import { chargeAccepted, chargeCustomerOnFile } from '@/lib/charges'
import { enqueueFailedPayment, handleSuccessfulCharge } from '@/lib/after-charge'
import { getCompanyPlan } from '@/lib/company'
import { persistPaymentRecordWithRetry, chargeIdempotencyKey } from '@/lib/payments'
import { isProActive } from '@/lib/pro'
import { nextRetryAt, retriesExhausted } from '@/lib/retries'
import { isPastEndDate, nextChargeDate, todayIso } from '@/lib/schedule'
import { centsToDollars } from '@/lib/fees'
import { customerBelongsToBusiness } from '@/lib/same-business'

export async function chargeInvoice(invoiceId: string, businessId: string) {
  const admin = createAdminClient()
  const { data: invoice } = await admin
    .from('invoices')
    .select('*, invoice_line_items(*)')
    .eq('id', invoiceId)
    .eq('business_id', businessId)
    .maybeSingle()

  if (!invoice) return { ok: false as const, status: 404, error: 'Invoice not found' }
  if (invoice.status === 'charged' || invoice.status === 'processing') {
    return { ok: true as const, alreadyCharged: true, invoice }
  }

  const company = await getCompanyPlan(businessId)
  const { refreshPayoutGate } = await import('@/lib/payouts-server')
  const { payoutErrorBody } = await import('@/lib/payouts')
  const gate = await refreshPayoutGate({ ...(company || {}), id: businessId })
  if (!gate.ok) return { ok: false as const, status: 409, ...payoutErrorBody(gate) }
  const { data: customer } = await admin
    .from('customers')
    .select('id, business_id, full_name, name, email, phone, stripe_customer_id, stripe_payment_method, payment_method_type, payment_method')
    .eq('id', invoice.customer_id)
    .maybeSingle()

  if (!company || !customer) return { ok: false as const, status: 404, error: 'Customer not found' }
  if (!customerBelongsToBusiness(customer.business_id, businessId) || !customerBelongsToBusiness(customer.business_id, invoice.business_id)) {
    return { ok: false as const, status: 403, error: 'Customer does not belong to this business' }
  }

  const lines = invoice.invoice_line_items || []
  const description = lines.map((line: { description: string }) => line.description).join(', ') || 'Invoice'

  try {
    const { paymentIntent, breakdown } = await chargeCustomerOnFile({
      customer,
      company,
      jobAmountCents: invoice.total_cents,
      description: `${company.name || 'Servaia'}: ${description}`,
      idempotencyKey: chargeIdempotencyKey('invoice', invoice.id),
      metadata: {
        customerId: customer.id,
        businessId,
        invoiceId: invoice.id,
        source: 'invoice',
      },
    })

    if (!chargeAccepted(paymentIntent.status)) {
      await admin.from('invoices').update({ status: 'failed', stripe_charge_id: paymentIntent.id }).eq('id', invoice.id)
      await enqueueFailedPayment({
        businessId,
        customerId: customer.id,
        source: 'invoice',
        sourceId: invoice.id,
        amountCents: breakdown.chargeAmountCents,
        description,
        errorMessage: paymentIntent.status,
      })
      return { ok: false as const, status: 402, error: 'Payment failed' }
    }

    const paymentStatus = paymentIntent.status === 'processing' ? 'processing' : 'charged'
    const persisted = await persistPaymentRecordWithRetry({
      businessId,
      customerId: customer.id,
      paymentIntentId: paymentIntent.id,
      chargeAmountCents: breakdown.chargeAmountCents,
      surchargeAmountCents: 0,
      notes: invoice.notes,
      paymentStatus,
      paymentMethodType: breakdown.method,
      source: 'invoice',
      sourceId: invoice.id,
      services: lines.map((line: { description: string; quantity: number; unit_price_cents: number }) => ({
        name: `${line.description} × ${line.quantity}`,
        price_charged: (Math.round(line.quantity * line.unit_price_cents) / 100).toFixed(2),
        isCustom: true,
      })),
    })

    await admin
      .from('invoices')
      .update({
        status: paymentStatus === 'processing' ? 'processing' : 'charged',
        stripe_charge_id: paymentIntent.id,
        payment_id: persisted.job?.id || null,
        charged_at: new Date().toISOString(),
      })
      .eq('id', invoice.id)

    if (paymentStatus === 'charged') {
      await handleSuccessfulCharge({
        businessId,
        customerId: customer.id,
        paymentId: persisted.job?.id,
        amountDollars: centsToDollars(breakdown.chargeAmountCents),
      })
    }

    return {
      ok: true as const,
      invoiceId: invoice.id,
      chargeId: paymentIntent.id,
      status: paymentIntent.status,
      amount: centsToDollars(breakdown.chargeAmountCents),
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Payment failed'
    await admin.from('invoices').update({ status: 'failed' }).eq('id', invoice.id)
    await enqueueFailedPayment({
      businessId,
      customerId: invoice.customer_id,
      source: 'invoice',
      sourceId: invoice.id,
      amountCents: invoice.total_cents,
      description,
      errorMessage: message,
    })
    return { ok: false as const, status: 402, error: message }
  }
}

export async function runDueRecurringCharges(now = new Date()) {
  const admin = createAdminClient()
  const today = todayIso(now)
  const { data: plans } = await admin
    .from('recurring_plans')
    .select('*')
    .eq('status', 'active')
    .lte('next_charge_date', today)

  let charged = 0
  let failed = 0

  for (const plan of plans || []) {
    const company = await getCompanyPlan(plan.business_id)
    if (!company || !isProActive(company)) continue
    const { refreshPayoutGate, notifyOwnerPayoutsNeeded } = await import('@/lib/payouts-server')
    const planGate = await refreshPayoutGate(company)
    if (!planGate.ok) {
      await notifyOwnerPayoutsNeeded(plan.business_id, 'Repeat billing is waiting because payouts are not ready.')
      continue
    }
    if (isPastEndDate(plan.next_charge_date, plan.end_date)) {
      await admin.from('recurring_plans').update({ status: 'completed', updated_at: now.toISOString() }).eq('id', plan.id)
      continue
    }

    const { data: customer } = await admin
      .from('customers')
      .select('id, business_id, stripe_customer_id, stripe_payment_method, payment_method_type')
      .eq('id', plan.customer_id)
      .maybeSingle()

    if (!customer || !customerBelongsToBusiness(customer.business_id, plan.business_id)) continue

    if (plan.last_payment_id) {
      const { data: lastPayment } = await admin
        .from('payments')
        .select('id, payment_status, amount, amount_received, source, source_id')
        .eq('id', plan.last_payment_id)
        .maybeSingle()
      const { cardChargeBlocked } = await import('@/lib/offline-payments')
      if (lastPayment && lastPayment.source === 'recurring' && cardChargeBlocked(lastPayment) && lastPayment.payment_status !== 'charged' && lastPayment.payment_status !== 'succeeded') {
        continue
      }
    }

    try {
      const { paymentIntent, breakdown } = await chargeCustomerOnFile({
        customer,
        company,
        jobAmountCents: plan.amount_cents,
        description: `${company.name || 'Servaia'}: ${plan.description || 'Recurring service'}`,
        idempotencyKey: chargeIdempotencyKey('recurring', `${plan.id}:${plan.next_charge_date}`),
        metadata: {
          customerId: customer.id,
          businessId: plan.business_id,
          recurringPlanId: plan.id,
          source: 'recurring',
        },
      })

      if (!chargeAccepted(paymentIntent.status)) {
        failed++
        await enqueueFailedPayment({
          businessId: plan.business_id,
          customerId: plan.customer_id,
          source: 'recurring',
          sourceId: plan.id,
          amountCents: plan.amount_cents,
          description: plan.description || 'Recurring service',
          errorMessage: paymentIntent.status,
        })
        continue
      }

      const paymentStatus = paymentIntent.status === 'processing' ? 'processing' : 'charged'
      const persisted = await persistPaymentRecordWithRetry({
        businessId: plan.business_id,
        customerId: plan.customer_id,
        paymentIntentId: paymentIntent.id,
        chargeAmountCents: breakdown.chargeAmountCents,
        surchargeAmountCents: 0,
        notes: plan.description,
        paymentStatus,
        paymentMethodType: breakdown.method,
        source: 'recurring',
        sourceId: plan.id,
        services: [{ name: plan.description || 'Recurring service', price_charged: centsToDollars(plan.amount_cents), isCustom: true }],
      })

      const following = nextChargeDate(plan.next_charge_date, plan.frequency, plan.custom_interval_days)
      const completed = isPastEndDate(following, plan.end_date)
      await admin
        .from('recurring_plans')
        .update({
          last_charged_at: now.toISOString(),
          last_payment_id: persisted.job?.id || null,
          next_charge_date: following,
          status: completed ? 'completed' : 'active',
          updated_at: now.toISOString(),
        })
        .eq('id', plan.id)

      if (paymentStatus === 'charged') {
        await handleSuccessfulCharge({
          businessId: plan.business_id,
          customerId: plan.customer_id,
          paymentId: persisted.job?.id,
          amountDollars: centsToDollars(breakdown.chargeAmountCents),
        })
      }
      charged++
    } catch (err: unknown) {
      failed++
      await enqueueFailedPayment({
        businessId: plan.business_id,
        customerId: plan.customer_id,
        source: 'recurring',
        sourceId: plan.id,
        amountCents: plan.amount_cents,
        description: plan.description || 'Recurring service',
        errorMessage: err instanceof Error ? err.message : 'Payment failed',
      })
    }
  }

  return { charged, failed, processed: (plans || []).length }
}

export async function runDueRetries(now = new Date()) {
  const admin = createAdminClient()
  const { data: retries } = await admin
    .from('payment_retries')
    .select('*')
    .eq('status', 'pending')
    .lte('next_retry_at', now.toISOString())

  let succeeded = 0
  let failed = 0

  for (const retry of retries || []) {
    const company = await getCompanyPlan(retry.business_id)
    if (!company || !isProActive(company)) continue
    const { refreshPayoutGate } = await import('@/lib/payouts-server')
    try {
      const retryGate = await refreshPayoutGate(company)
      if (!retryGate.ok) {
        failed++
        await admin.from('payment_retries').update({
          last_error: retryGate.message,
          updated_at: now.toISOString(),
        }).eq('id', retry.id)
        continue
      }
    } catch (err: unknown) {
      failed++
      await admin.from('payment_retries').update({
        last_error: err instanceof Error ? err.message : 'Unable to refresh Stripe charge status',
        updated_at: now.toISOString(),
      }).eq('id', retry.id)
      continue
    }

    const { data: customer } = await admin
      .from('customers')
      .select('id, business_id, stripe_customer_id, stripe_payment_method, payment_method_type')
      .eq('id', retry.customer_id)
      .maybeSingle()
    if (!customer || !customerBelongsToBusiness(customer.business_id, retry.business_id)) continue

    const attempt = (retry.attempt_count || 0) + 1
    if (retry.payment_id) {
      const { data: existingJob } = await admin
        .from('payments')
        .select('id, payment_status, amount, amount_received')
        .eq('id', retry.payment_id)
        .maybeSingle()
      const { cardChargeBlocked } = await import('@/lib/offline-payments')
      if (existingJob && cardChargeBlocked(existingJob)) {
        await admin.from('payment_retries').update({
          status: 'cancelled',
          last_error: 'Already marked paid',
          updated_at: now.toISOString(),
        }).eq('id', retry.id)
        continue
      }
    }
    try {
      const { paymentIntent, breakdown } = await chargeCustomerOnFile({
        customer,
        company,
        jobAmountCents: retry.amount_cents,
        description: `${company.name || 'Servaia'}: ${retry.description || 'Retry'}`,
        idempotencyKey: chargeIdempotencyKey('retry', `${retry.id}:${attempt}`),
        metadata: {
          customerId: customer.id,
          businessId: retry.business_id,
          retryId: retry.id,
          source: 'retry',
        },
      })

      if (!chargeAccepted(paymentIntent.status)) {
        throw new Error(paymentIntent.status)
      }

      const paymentStatus = paymentIntent.status === 'processing' ? 'processing' : 'charged'
      const persisted = await persistPaymentRecordWithRetry({
        existingJobId: retry.payment_id,
        businessId: retry.business_id,
        customerId: retry.customer_id,
        paymentIntentId: paymentIntent.id,
        chargeAmountCents: breakdown.chargeAmountCents,
        surchargeAmountCents: 0,
        paymentStatus,
        paymentMethodType: breakdown.method,
        source: retry.source,
        sourceId: retry.source_id,
      })

      await admin
        .from('payment_retries')
        .update({
          status: 'succeeded',
          attempt_count: attempt,
          payment_id: persisted.job?.id || retry.payment_id,
          updated_at: now.toISOString(),
        })
        .eq('id', retry.id)

      if (paymentStatus === 'charged') {
        await handleSuccessfulCharge({
          businessId: retry.business_id,
          customerId: retry.customer_id,
          paymentId: persisted.job?.id,
          amountDollars: centsToDollars(breakdown.chargeAmountCents),
        })
      }
      succeeded++
    } catch (err: unknown) {
      failed++
      const exhausted = retriesExhausted(attempt)
      const next = exhausted ? null : nextRetryAt(new Date(retry.created_at), attempt)
      await admin
        .from('payment_retries')
        .update({
          attempt_count: attempt,
          status: exhausted ? 'exhausted' : 'pending',
          next_retry_at: next?.toISOString() || null,
          last_error: err instanceof Error ? err.message : 'Payment failed',
          updated_at: now.toISOString(),
        })
        .eq('id', retry.id)
    }
  }

  return { succeeded, failed, processed: (retries || []).length }
}
