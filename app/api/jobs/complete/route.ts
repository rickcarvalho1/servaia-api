import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireCustomerAccess } from '@/lib/auth'
import { centsToDollars } from '@/lib/fees'
import { chargeAccepted, chargeCustomerOnFile } from '@/lib/charges'
import { enqueueFailedPayment, handleSuccessfulCharge } from '@/lib/after-charge'
import {
  chargeIdempotencyKey,
  persistPaymentRecordWithRetry,
} from '@/lib/payments'
import {
  sendSMS,
  sendEmail,
  buildSMSReceipt,
  buildEmailReceipt,
} from '@/lib/notifications'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const {
      customerId,
      services,
      crewMember,
      notes,
      idempotencyKey,
    } = body

    if (!customerId || !services || services.length === 0) {
      return NextResponse.json({ error: 'customerId and services required' }, { status: 400 })
    }

    const access = await requireCustomerAccess(customerId)
    if (!access.ok) return access.response

    const supabase = await createAdminClient()

    const { data: customer, error: custErr } = await supabase
      .from('customers')
      .select('*, service_companies(id, name, surcharge_enabled, surcharge_percentage, stripe_account_id, stripe_connect_status, plan, subscription_status, pro_current_period_end)')
      .eq('id', customerId)
      .single()

    if (custErr || !customer) {
      return NextResponse.json({ error: 'Customer not found' }, { status: 404 })
    }

    const company = Array.isArray(customer.service_companies) ? customer.service_companies[0] : customer.service_companies
    const businessName = company?.name || 'Servaia'
    const businessId = company?.id || access.membership.businessId
    const customerName = customer.full_name || customer.name || 'Valued Customer'
    const paymentMethod = customer.payment_method || 'card'
    const payOffline = Boolean(body.payOffline)
    const isManual = payOffline || paymentMethod === 'cash_check' || paymentMethod === 'invoice'

    const jobAmountCents = services.reduce(
      (sum: number, s: any) => sum + Math.round(parseFloat(s.price) * 100),
      0,
    )

    if (jobAmountCents <= 0) {
      return NextResponse.json({ error: 'Total must be greater than $0' }, { status: 400 })
    }

    const serviceNames = services.map((s: any) => s.name).join(', ')

    if (isManual) {
      const totalDollars = centsToDollars(jobAmountCents)
      const { data: job, error: jobErr } = await supabase
        .from('payments')
        .insert({
          business_id: businessId,
          customer_id: customerId,
          amount: parseFloat(totalDollars),
          surcharge_amount: 0,
          payment_status: 'unpaid',
          amount_received: 0,
          job_status: 'completed',
          crew_member: crewMember || null,
          notes: notes || null,
          completed_at: new Date().toISOString(),
          sms_sent: false,
          email_sent: false,
        })
        .select()
        .single()

      if (jobErr || !job) {
        return NextResponse.json({ error: 'Failed to save job' }, { status: 500 })
      }

      await supabase.from('job_services').insert(
        services.map((s: any) => ({
          job_id: job.id,
          service_id: s.serviceId || null,
          name: s.name,
          price_charged: parseFloat(s.price),
          is_custom: s.isCustom || false,
        })),
      )

      return NextResponse.json({
        success: true,
        jobId: job.id,
        amount: totalDollars,
        manual: true,
      })
    }

    if (body.existingJobId) {
      const { data: existingJob } = await supabase
        .from('payments')
        .select('id, payment_status, amount, amount_received')
        .eq('id', body.existingJobId)
        .maybeSingle()
      const { cardChargeBlocked } = await import('@/lib/offline-payments')
      if (existingJob && cardChargeBlocked(existingJob)) {
        return NextResponse.json({ error: cardChargeBlocked(existingJob) }, { status: 409 })
      }
    }

    const { localPreviewEnabled } = await import('@/lib/local-preview')
    if (!localPreviewEnabled() && (!customer.stripe_customer_id || !customer.stripe_payment_method)) {
      return NextResponse.json({ error: 'Customer has no card or bank account on file' }, { status: 402 })
    }
    if (localPreviewEnabled() && customer.card_status !== 'active' && customer.card_status !== 'authorized') {
      return NextResponse.json({ error: 'Customer has no card or bank account on file' }, { status: 402 })
    }

    const { refreshPayoutGate, notifyOwnerPayoutsNeeded } = await import('@/lib/payouts-server')
    const { payoutErrorBody } = await import('@/lib/payouts')
    const gate = await refreshPayoutGate({ ...(company || {}), id: businessId })
    if (!gate.ok) {
      if (access.membership.role === 'tech') {
        const totalDollars = centsToDollars(jobAmountCents)
        const { data: job } = await supabase.from('payments').insert({
          business_id: businessId,
          customer_id: customerId,
          amount: parseFloat(totalDollars),
          payment_status: 'unpaid',
          amount_received: 0,
          job_status: 'completed',
          crew_member: crewMember || null,
          notes: notes || null,
          completed_at: new Date().toISOString(),
        }).select().single()
        await notifyOwnerPayoutsNeeded(businessId, 'A crew member finished a job, but payouts are not ready. The job is saved and unpaid.')
        return NextResponse.json({
          success: true,
          jobId: job?.id,
          amount: totalDollars,
          manual: true,
          unpaid: true,
          crewNotice: "Payments aren't set up yet. Your owner has been notified.",
          paymentStatus: 'unpaid',
        })
      }
      return NextResponse.json(payoutErrorBody(gate), { status: 409 })
    }
    const stripeAccountId = company?.stripe_account_id
    const { localPreviewEnabled: previewCharge } = await import('@/lib/local-preview')
    if (previewCharge()) {
      const totalDollars = centsToDollars(jobAmountCents)
      const { data: job } = await supabase.from('payments').insert({
        business_id: businessId,
        customer_id: customerId,
        amount: parseFloat(totalDollars),
        payment_status: 'charged',
        amount_received: parseFloat(totalDollars),
        job_status: 'completed',
        crew_member: crewMember || null,
        notes: notes || null,
        completed_at: new Date().toISOString(),
      }).select().single()
      return NextResponse.json({ success: true, jobId: job?.id, amount: totalDollars, paymentStatus: 'charged', preview: true })
    }

    const requestKey =
      typeof idempotencyKey === 'string' && idempotencyKey.trim()
        ? idempotencyKey.trim()
        : `${customerId}:${jobAmountCents}:${serviceNames}`

    let paymentIntent
    let breakdown
    try {
      const charged = await chargeCustomerOnFile({
        customer,
        company: { id: businessId, name: businessName, stripe_account_id: stripeAccountId, stripe_connect_status: company?.stripe_connect_status, charges_enabled: company?.charges_enabled },
        jobAmountCents,
        description: `${businessName}: ${serviceNames}`,
        idempotencyKey: chargeIdempotencyKey('complete', requestKey),
        metadata: {
          customerId,
          businessId,
          businessName,
          crewMember: crewMember || '',
        },
      })
      paymentIntent = charged.paymentIntent
      breakdown = charged.breakdown
    } catch (chargeErr: any) {
      await enqueueFailedPayment({
        businessId,
        customerId,
        source: 'job',
        amountCents: jobAmountCents,
        description: serviceNames,
        errorMessage: chargeErr.message || 'Payment failed',
      })
      throw chargeErr
    }

    const totalDollars = centsToDollars(breakdown.chargeAmountCents)

    if (!chargeAccepted(paymentIntent.status)) {
      await enqueueFailedPayment({
        businessId,
        customerId,
        source: 'job',
        amountCents: breakdown.chargeAmountCents,
        description: serviceNames,
        errorMessage: paymentIntent.status,
      })
      return NextResponse.json({
        error: 'Payment failed',
        status: paymentIntent.status,
      }, { status: 402 })
    }

    const persisted = await persistPaymentRecordWithRetry({
      businessId,
      customerId,
      paymentIntentId: paymentIntent.id,
      chargeAmountCents: breakdown.chargeAmountCents,
      surchargeAmountCents: breakdown.surchargeAmountCents,
      crewMember,
      notes,
      services,
      paymentStatus: paymentIntent.status === 'processing' ? 'processing' : 'charged',
      paymentMethodType: breakdown.method,
      source: 'job',
    })

    if (!persisted.job) {
      console.error('Payment succeeded but record was not saved', {
        paymentIntentId: paymentIntent.id,
        error: persisted.error,
      })
      return NextResponse.json({
        error: 'Payment succeeded but the job record could not be saved. Contact support with this charge id.',
        chargeId: paymentIntent.id,
      }, { status: 500 })
    }

    const job = persisted.job

    if (paymentIntent.status === 'succeeded') {
      await handleSuccessfulCharge({
        businessId,
        customerId,
        paymentId: job.id,
        amountDollars: totalDollars,
      })
    }

    return NextResponse.json({
      success: true,
      jobId: job.id,
      chargeId: paymentIntent.id,
      amount: totalDollars,
      surchargeAmount: breakdown.surchargeAmountCents / 100,
      paymentStatus: paymentIntent.status === 'processing' ? 'processing' : 'charged',
    })
  } catch (err: any) {
    if (err?.code === 'PAYOUTS_NOT_CONNECTED' || err?.code === 'PAYOUTS_PENDING') {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 409 })
    }
    if (err.type === 'StripeCardError') {
      return NextResponse.json({
        error: `Card declined: ${err.message}`,
        code: err.code,
      }, { status: 402 })
    }
    console.error('Job complete error:', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
