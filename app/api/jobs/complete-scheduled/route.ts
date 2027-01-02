import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireJobAccess } from '@/lib/auth'
import { centsToDollars } from '@/lib/fees'
import { chargeAccepted, chargeCustomerOnFile } from '@/lib/charges'
import { enqueueFailedPayment, handleSuccessfulCharge } from '@/lib/after-charge'
import {
  chargeIdempotencyKey,
  persistPaymentRecordWithRetry,
} from '@/lib/payments'
import { chargeQuoteJobBalance, loadQuoteForJob } from '@/lib/quote-payments'


export async function POST(request: Request) {
  try {
    const { jobId, crewMember, paymentNote, payOffline } = await request.json()

    if (!jobId) {
      return NextResponse.json({ error: 'jobId is required' }, { status: 400 })
    }

    const access = await requireJobAccess(jobId)
    if (!access.ok) return access.response

    const { completionDecision } = await import('@/lib/job-claim')
    const decision = completionDecision(access.job as any)
    if (decision === 'already') {
      return NextResponse.json({
        success: true,
        jobId,
        amount: Number(access.job.amount || 0).toFixed(2),
        alreadyCompleted: true,
        paymentStatus: access.job.payment_status,
      })
    }
    if (decision === 'busy') {
      return NextResponse.json({ error: 'This job is already being finished. It will not be charged twice.' }, { status: 409 })
    }
    const claimClient = await createAdminClient()
    const { data: claimed } = await claimClient
      .from('payments')
      .update({ job_status: 'completing', completion_claimed_at: new Date().toISOString() })
      .eq('id', jobId)
      .eq('job_status', 'scheduled')
      .select('id')
    if (!claimed || (Array.isArray(claimed) && claimed.length === 0)) {
      return NextResponse.json({ error: 'This job is already being finished. It will not be charged twice.' }, { status: 409 })
    }
    const releaseClaim = async () => {
      await claimClient.from('payments').update({ job_status: 'scheduled', completion_claimed_at: null }).eq('id', jobId).eq('job_status', 'completing')
    }

    const { localPreviewEnabled } = await import('@/lib/local-preview')
    if (localPreviewEnabled()) {
      const admin = await createAdminClient()
      const { data: previewCompany } = await admin.from('service_companies').select('id, stripe_account_id, stripe_connect_status').eq('id', access.membership.businessId).maybeSingle()
      const { payoutChargeGate, payoutErrorBody } = await import('@/lib/payouts')
      const previewGate = payoutChargeGate(previewCompany)
      const manual = Boolean(payOffline) || !previewGate.ok
      if (!previewGate.ok && access.membership.role !== 'tech' && !payOffline) {
        await releaseClaim()
        return NextResponse.json(payoutErrorBody(previewGate), { status: 409 })
      }
      if (!previewGate.ok && access.membership.role === 'tech' && !payOffline) {
        const { notifyOwnerPayoutsNeeded } = await import('@/lib/payouts-server')
        await notifyOwnerPayoutsNeeded(access.membership.businessId, 'A crew member finished a job, but payouts are not ready. The job is saved and unpaid.')
      }
      if (access.job.job_status === 'completed' && ['charged', 'succeeded', 'paid', 'unpaid', 'partial', 'needs_review'].includes(String(access.job.payment_status || ''))) {
        return NextResponse.json({
          success: true,
          jobId,
          amount: Number(access.job.amount || 0).toFixed(2),
          alreadyCompleted: true,
          paymentStatus: access.job.payment_status,
          manual: access.job.payment_status !== 'charged',
        })
      }
      await admin.from('payments').update({
        job_status: 'completed',
        payment_status: manual ? 'unpaid' : 'charged',
        amount_received: manual ? 0 : undefined,
        completed_at: new Date().toISOString(),
      }).eq('id', jobId)
      const { refreshSeriesPrice } = await import('@/lib/visit-series-server')
      await refreshSeriesPrice(jobId)
      const { data: previewJob } = await admin.from('payments').select('amount, job_services(price_charged)').eq('id', jobId).maybeSingle()
      const amount = Number(previewJob?.amount || 0) || (previewJob?.job_services || []).reduce((sum: number, line: any) => sum + Number(line.price_charged || 0), 0)
      if (!manual) {
        await handleSuccessfulCharge({
          businessId: access.membership.businessId,
          customerId: access.job.customer_id,
          paymentId: jobId,
          amountDollars: amount.toFixed(2),
        })
      }
      return NextResponse.json({
        success: true,
        jobId,
        amount: amount.toFixed(2),
        manual,
        preview: true,
        paymentStatus: manual ? 'unpaid' : 'charged',
        crewNotice: !previewGate.ok && access.membership.role === 'tech' ? "Payments aren't set up yet. Your owner has been notified." : undefined,
      })
    }

    const { crewCanChargeJob } = await import('@/lib/job-access')
    const { cardChargeBlocked } = await import('@/lib/offline-payments')
    if (!crewCanChargeJob({
      membership: access.membership,
      assignedTo: (access.job as any).assigned_to,
      crewMember: (access.job as any).crew_member,
    })) {
      await releaseClaim()
      return NextResponse.json({ error: 'You can only finish jobs assigned to you.' }, { status: 403 })
    }

    const supabase = await createAdminClient()

    const { data: job, error: jobErr } = await supabase
      .from('payments')
      .select(`
        *,
        customers (
          id, full_name, name, email, phone,
          stripe_customer_id, stripe_payment_method, payment_method_type,
          payment_method,
          service_companies (id, name, surcharge_enabled, surcharge_percentage, stripe_account_id, stripe_connect_status, plan, subscription_status, pro_current_period_end)
        ),
        job_services (name, price_charged)
      `)
      .eq('id', jobId)
      .single()

    if (jobErr || !job) {
      await releaseClaim()
      return NextResponse.json({ error: 'Job not found' }, { status: 404 })
    }

    if (job.job_status === 'completed' && (job.payment_status === 'charged' || job.payment_status === 'succeeded' || job.payment_status === 'paid' || job.payment_status === 'unpaid' || job.payment_status === 'partial' || job.payment_status === 'needs_review' || job.payment_status === 'manual_collection')) {
      return NextResponse.json({
        success: true,
        jobId,
        chargeId: job.stripe_charge_id,
        amount: Number(job.amount || 0).toFixed(2),
        alreadyCompleted: true,
      })
    }

    const customer = job.customers as any
    let company = Array.isArray(customer.service_companies)
      ? customer.service_companies[0]
      : customer.service_companies
    if (!company?.stripe_account_id) {
      const { data: companyRow } = await supabase
        .from('service_companies')
        .select('id, name, surcharge_enabled, surcharge_percentage, stripe_account_id, stripe_connect_status, plan, subscription_status, pro_current_period_end')
        .eq('id', job.business_id)
        .maybeSingle()
      company = companyRow || company
    }

    const { refreshSeriesPrice } = await import('@/lib/visit-series-server')
    await refreshSeriesPrice(jobId)
    const { data: refreshed } = await supabase.from('payments').select('amount, job_services(name, price_charged)').eq('id', jobId).maybeSingle()
    if (refreshed) {
      job.amount = refreshed.amount
      job.job_services = refreshed.job_services
    }

    const quote = await loadQuoteForJob(supabase, job)
    if (quote) {
      const quoteCharge = await chargeQuoteJobBalance({
        admin: supabase,
        job,
        customer,
        company,
        crewMember,
      })
      if (!quoteCharge.ok) {
        await releaseClaim()
        return NextResponse.json({
          error: quoteCharge.error,
          status: 'paymentStatus' in quoteCharge ? quoteCharge.paymentStatus : undefined,
        }, { status: quoteCharge.status })
      }

      const totalDollars = centsToDollars(quoteCharge.totalCents)
      const chargedDollars = centsToDollars(quoteCharge.amountCents)

      if (quoteCharge.charged && quoteCharge.paymentStatus === 'succeeded') {
        await handleSuccessfulCharge({
          businessId: job.business_id,
          customerId: customer.id,
          paymentId: jobId,
          amountDollars: chargedDollars,
        })
      }

      return NextResponse.json({
        success: true,
        jobId,
        chargeId: quoteCharge.paymentIntentId,
        amount: totalDollars,
        remainingCharged: chargedDollars,
        charged: quoteCharge.charged,
        paymentStatus: quoteCharge.paymentStatus === 'processing' ? 'processing' : 'charged',
      })
    }

    const services = job.job_services as any[]
    const jobAmountCents = services.reduce(
      (sum: number, s: any) => sum + Math.round(parseFloat(s.price_charged) * 100),
      0,
    )

    if (jobAmountCents <= 0) {
      await releaseClaim()
      return NextResponse.json({ error: 'Total must be greater than $0' }, { status: 400 })
    }

    const customerName = customer.full_name || customer.name || 'Customer'
    const businessName = company?.name || 'Servaia'
    const serviceNames = services.map((s: any) => s.name).join(', ')
    const paymentMethod = customer.payment_method || 'card'
    const isManual = Boolean(payOffline) || paymentMethod === 'cash_check' || paymentMethod === 'invoice'

    const blocked = cardChargeBlocked(job)
    if (!isManual && blocked) {
      await releaseClaim()
      return NextResponse.json({ error: blocked }, { status: 409 })
    }

    if (isManual) {
      const totalDollars = centsToDollars(jobAmountCents)

      const { error: updateError } = await supabase
        .from('payments')
        .update({
          job_status: 'completed',
          payment_status: 'unpaid',
          amount_received: 0,
          amount: parseFloat(totalDollars),
          crew_member: crewMember || job.crew_member || null,
          completed_at: new Date().toISOString(),
          notes: paymentNote
            ? `${job.notes ? job.notes + ' | ' : ''}Payment: ${paymentNote}`
            : job.notes || null,
        })
        .eq('id', jobId)

      if (updateError) {
        return NextResponse.json({ error: 'Failed to save job completion' }, { status: 500 })
      }

      return NextResponse.json({
        success: true,
        jobId,
        amount: totalDollars,
        manual: true,
        paymentMethod,
      })
    }

    const { refreshPayoutGate, notifyOwnerPayoutsNeeded } = await import('@/lib/payouts-server')
    const { payoutErrorBody } = await import('@/lib/payouts')
    const gate = await refreshPayoutGate({ ...(company || {}), id: company?.id || job.business_id })
    if (!gate.ok) {
      if (access.membership.role === 'tech') {
        const totalDollars = centsToDollars(jobAmountCents)
        await supabase.from('payments').update({
          job_status: 'completed',
          payment_status: 'unpaid',
          amount_received: 0,
          amount: parseFloat(totalDollars),
          crew_member: crewMember || job.crew_member || null,
          completed_at: new Date().toISOString(),
        }).eq('id', jobId)
        await notifyOwnerPayoutsNeeded(job.business_id, 'A crew member finished a job, but payouts are not ready. The job is saved and unpaid.')
        return NextResponse.json({
          success: true,
          jobId,
          amount: totalDollars,
          manual: true,
          unpaid: true,
          crewNotice: "Payments aren't set up yet. Your owner has been notified.",
          paymentStatus: 'unpaid',
        })
      }
      await releaseClaim()
      return NextResponse.json(payoutErrorBody(gate), { status: 409 })
    }
    const stripeAccountId = company?.stripe_account_id

    if (!customer.stripe_customer_id || !customer.stripe_payment_method) {
      await releaseClaim()
      return NextResponse.json({ error: 'Customer has no card or bank account on file' }, { status: 402 })
    }

    let paymentIntent
    let breakdown
    try {
      const charged = await chargeCustomerOnFile({
        customer,
        company: {
          id: company?.id || job.business_id,
          name: businessName,
          stripe_account_id: stripeAccountId,
          stripe_connect_status: company?.stripe_connect_status,
          charges_enabled: company?.charges_enabled,
        },
        jobAmountCents,
        description: `${businessName}: ${serviceNames}`,
        idempotencyKey: chargeIdempotencyKey('scheduled', jobId),
        metadata: {
          jobId,
          customerId: customer.id,
          businessId: company?.id || job.business_id,
          businessName,
          crewMember: crewMember || '',
        },
      })
      paymentIntent = charged.paymentIntent
      breakdown = charged.breakdown
    } catch (chargeErr: any) {
      await supabase
        .from('payments')
        .update({ payment_status: 'failed', job_status: 'scheduled', completion_claimed_at: null })
        .eq('id', jobId)
      await enqueueFailedPayment({
        businessId: job.business_id,
        customerId: customer.id,
        paymentId: jobId,
        source: 'job',
        sourceId: jobId,
        amountCents: jobAmountCents,
        description: serviceNames,
        errorMessage: chargeErr.message || 'Payment failed',
      })
      throw chargeErr
    }

    const totalDollars = centsToDollars(breakdown.chargeAmountCents)

    if (!chargeAccepted(paymentIntent.status)) {
      await supabase
        .from('payments')
        .update({ payment_status: 'failed', stripe_charge_id: paymentIntent.id, job_status: 'scheduled', completion_claimed_at: null })
        .eq('id', jobId)
      await enqueueFailedPayment({
        businessId: job.business_id,
        customerId: customer.id,
        paymentId: jobId,
        source: 'job',
        sourceId: jobId,
        amountCents: breakdown.chargeAmountCents,
        description: serviceNames,
        errorMessage: paymentIntent.status,
      })
      return NextResponse.json({ error: 'Payment failed', status: paymentIntent.status }, { status: 402 })
    }

    const persisted = await persistPaymentRecordWithRetry({
      existingJobId: jobId,
      businessId: job.business_id,
      customerId: customer.id,
      paymentIntentId: paymentIntent.id,
      chargeAmountCents: breakdown.chargeAmountCents,
      surchargeAmountCents: breakdown.surchargeAmountCents,
      crewMember: crewMember || job.crew_member || null,
      notes: job.notes || null,
      paymentStatus: paymentIntent.status === 'processing' ? 'processing' : 'charged',
      paymentMethodType: breakdown.method,
      source: 'job',
      sourceId: jobId,
    })

    if (!persisted.job) {
      console.error('Scheduled payment succeeded but record was not saved', {
        jobId,
        paymentIntentId: paymentIntent.id,
        error: persisted.error,
      })
      return NextResponse.json({
        error: 'Payment succeeded but the job record could not be saved. Contact support with this charge id.',
        chargeId: paymentIntent.id,
      }, { status: 500 })
    }

    if (paymentIntent.status === 'succeeded') {
      await handleSuccessfulCharge({
        businessId: job.business_id,
        customerId: customer.id,
        paymentId: jobId,
        amountDollars: totalDollars,
      })
    }

    return NextResponse.json({
      success: true,
      jobId,
      chargeId: paymentIntent.id,
      amount: totalDollars,
      surchargeAmount: breakdown.surchargeAmountCents / 100,
      manual: false,
      paymentStatus: paymentIntent.status === 'processing' ? 'processing' : 'charged',
    })
  } catch (err: any) {
    try {
      const admin = await createAdminClient()
      const body = await request.clone().json().catch(() => ({}))
      if (body.jobId) {
        await admin.from('payments').update({ job_status: 'scheduled', completion_claimed_at: null }).eq('id', body.jobId).eq('job_status', 'completing')
      }
    } catch {}
    if (err?.code === 'PAYOUTS_NOT_CONNECTED' || err?.code === 'PAYOUTS_PENDING') {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 409 })
    }
    if (err.type === 'StripeCardError') {
      return NextResponse.json({ error: `Card declined: ${err.message}`, code: err.code }, { status: 402 })
    }
    console.error('Complete scheduled job error:', err)
    return NextResponse.json({ error: err.message, code: err.code }, { status: 500 })
  }
}
