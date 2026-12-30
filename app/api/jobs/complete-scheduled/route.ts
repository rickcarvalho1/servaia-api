import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireJobAccess } from '@/lib/auth'
import { centsToDollars } from '@/lib/fees'
import { getFromEmail, getSupportEmail } from '@/lib/email'
import { chargeAccepted, chargeCustomerOnFile } from '@/lib/charges'
import { enqueueFailedPayment, handleSuccessfulCharge } from '@/lib/after-charge'
import {
  chargeIdempotencyKey,
  persistPaymentRecordWithRetry,
} from '@/lib/payments'
import { chargeQuoteJobBalance, loadQuoteForJob } from '@/lib/quote-payments'

async function sendSMSReceipt({ phone, customerName, businessName, serviceNames, totalDollars, surchargeAmount, isManual }: any) {
  const twilioSid = process.env.TWILIO_ACCOUNT_SID
  const twilioAuth = process.env.TWILIO_AUTH_TOKEN
  const twilioPhone = process.env.TWILIO_PHONE_NUMBER
  if (!twilioSid || !twilioAuth || !twilioPhone) return false

  const body = isManual
    ? `Hi ${customerName}, your service from ${businessName} is complete. Services: ${serviceNames}. Total: $${totalDollars}. Thank you!`
    : `Hi ${customerName}, your service from ${businessName} is complete. Services: ${serviceNames}.${surchargeAmount ? ` Card surcharge: $${surchargeAmount.toFixed(2)}.` : ''} Total charged: $${totalDollars}. Thank you!`

  const formData = new URLSearchParams()
  formData.append('To', phone)
  formData.append('From', twilioPhone)
  formData.append('Body', body)

  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${twilioSid}:${twilioAuth}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: formData.toString(),
  })
  return res.ok
}

async function sendEmailReceipt({ email, customerName, businessName, services, totalDollars, surchargeAmount, isManual, paymentNote }: any) {
  const resendKey = process.env.RESEND_API_KEY
  const fromEmail = getFromEmail()
  if (!resendKey) return false

  const lineItemsHTML = services.map((s: any) => `
    <tr>
      <td style="padding:8px 0;border-bottom:1px solid #f0f0f0;color:#374151;">${s.name}</td>
      <td style="padding:8px 0;border-bottom:1px solid #f0f0f0;color:#374151;text-align:right;">$${parseFloat(s.price_charged).toFixed(2)}</td>
    </tr>`).join('')

  const surchargeRow = !isManual && surchargeAmount && surchargeAmount > 0 ? `
    <tr>
      <td style="padding:8px 0;border-bottom:1px solid #f0f0f0;color:#374151;font-weight:700;">Card surcharge</td>
      <td style="padding:8px 0;border-bottom:1px solid #f0f0f0;color:#374151;text-align:right;">$${surchargeAmount.toFixed(2)}</td>
    </tr>` : ''

  const paymentNoteRow = isManual && paymentNote ? `
    <tr>
      <td colspan="2" style="padding:8px 0;border-bottom:1px solid #f0f0f0;color:#6b7280;font-size:13px;">
        Payment note: ${paymentNote}
      </td>
    </tr>` : ''

  const chargeLabel = isManual ? 'Total due' : 'Total charged'
  const chargeSubtext = isManual
    ? `<p style="margin:0 0 24px;color:#6b7280;font-size:14px;">Your service has been completed. Please arrange payment at your convenience.</p>`
    : `<p style="margin:0 0 24px;color:#6b7280;font-size:14px;">Your service has been completed and your card has been charged.</p>`

  const html = `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f9fafb;font-family:ui-sans-serif,system-ui,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;padding:40px 20px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;border:1px solid #e5e7eb;">
        <tr><td style="background:#0E1117;padding:32px;text-align:center;border-radius:16px 16px 0 0;">
          <p style="margin:0;color:#ffffff;font-size:20px;font-weight:700;">${businessName}</p>
          <p style="margin:8px 0 0;color:#9ca3af;font-size:13px;">Service Receipt</p>
        </td></tr>
        <tr><td style="padding:32px;">
          <p style="margin:0 0 8px;color:#374151;">Hi ${customerName},</p>
          ${chargeSubtext}
          <table width="100%" cellpadding="0" cellspacing="0">
            ${lineItemsHTML}
            ${surchargeRow}
            ${paymentNoteRow}
            <tr>
              <td style="padding:16px 0 0;font-weight:700;color:#0E1117;">${chargeLabel}</td>
              <td style="padding:16px 0 0;font-weight:700;color:#0E1117;text-align:right;">$${totalDollars}</td>
            </tr>
          </table>
        </td></tr>
        <tr><td style="padding:20px 32px;background:#f9fafb;border-top:1px solid #e5e7eb;text-align:center;border-radius:0 0 16px 16px;">
          <p style="margin:0;color:#9ca3af;font-size:11px;">Powered by <strong>Servaia</strong></p>
        </td></tr>
      </table>
    </td></tr>
  </table>
  </body></html>`

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: `${businessName} <${fromEmail}>`,
      to: [email],
      reply_to: getSupportEmail(),
      subject: `Your receipt from ${businessName} — $${totalDollars}`,
      html,
    }),
  })
  return res.ok
}

export async function POST(request: Request) {
  try {
    const { jobId, crewMember, paymentNote, payOffline } = await request.json()

    if (!jobId) {
      return NextResponse.json({ error: 'jobId is required' }, { status: 400 })
    }

    const access = await requireJobAccess(jobId)
    if (!access.ok) return access.response

    const { localPreviewEnabled } = await import('@/lib/local-preview')
    if (localPreviewEnabled()) {
      const admin = await createAdminClient()
      const manual = Boolean(payOffline)
      await admin.from('payments').update({
        job_status: 'completed',
        payment_status: manual ? 'unpaid' : 'charged',
        amount_received: manual ? 0 : undefined,
        completed_at: new Date().toISOString(),
      }).eq('id', jobId)
      const { data: previewJob } = await admin.from('payments').select('amount, job_services(price_charged)').eq('id', jobId).maybeSingle()
      const amount = Number(previewJob?.amount || 0) || (previewJob?.job_services || []).reduce((sum: number, line: any) => sum + Number(line.price_charged || 0), 0)
      return NextResponse.json({ success: true, jobId, amount: amount.toFixed(2), manual, preview: true })
    }

    const { crewCanChargeJob } = await import('@/lib/job-access')
    const { cardChargeBlocked } = await import('@/lib/offline-payments')
    if (!crewCanChargeJob({
      membership: access.membership,
      assignedTo: (access.job as any).assigned_to,
      crewMember: (access.job as any).crew_member,
    })) {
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
          service_companies (id, name, surcharge_enabled, surcharge_percentage, stripe_account_id, plan, subscription_status, pro_current_period_end)
        ),
        job_services (name, price_charged)
      `)
      .eq('id', jobId)
      .single()

    if (jobErr || !job) {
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
        .select('id, name, surcharge_enabled, surcharge_percentage, stripe_account_id, plan, subscription_status, pro_current_period_end')
        .eq('id', job.business_id)
        .maybeSingle()
      company = companyRow || company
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
        return NextResponse.json({
          error: quoteCharge.error,
          status: 'paymentStatus' in quoteCharge ? quoteCharge.paymentStatus : undefined,
        }, { status: quoteCharge.status })
      }

      const totalDollars = centsToDollars(quoteCharge.totalCents)
      const chargedDollars = centsToDollars(quoteCharge.amountCents)
      let smsSent = false
      let emailSent = false
      const customerName = customer.full_name || customer.name || 'Customer'
      const businessName = company?.name || 'Servaia'
      const services = job.job_services as any[]
      const serviceNames = services.map((s: any) => s.name).join(', ')

      if (customer.phone) {
        smsSent = await sendSMSReceipt({
          phone: customer.phone,
          customerName,
          businessName,
          serviceNames,
          totalDollars: quoteCharge.charged ? chargedDollars : totalDollars,
          isManual: false,
        })
      }
      if (customer.email) {
        emailSent = await sendEmailReceipt({
          email: customer.email,
          customerName,
          businessName,
          services,
          totalDollars: quoteCharge.charged ? chargedDollars : totalDollars,
          isManual: false,
        })
      }

      await supabase.from('payments').update({ sms_sent: smsSent, email_sent: emailSent }).eq('id', jobId)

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
        smsSent,
        emailSent,
      })
    }

    const services = job.job_services as any[]
    const jobAmountCents = services.reduce(
      (sum: number, s: any) => sum + Math.round(parseFloat(s.price_charged) * 100),
      0,
    )

    if (jobAmountCents <= 0) {
      return NextResponse.json({ error: 'Total must be greater than $0' }, { status: 400 })
    }

    const customerName = customer.full_name || customer.name || 'Customer'
    const businessName = company?.name || 'Servaia'
    const serviceNames = services.map((s: any) => s.name).join(', ')
    const paymentMethod = customer.payment_method || 'card'
    const isManual = Boolean(payOffline) || paymentMethod === 'cash_check' || paymentMethod === 'invoice'

    const blocked = cardChargeBlocked(job)
    if (!isManual && blocked) {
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

      let smsSent = false
      let emailSent = false

      if (customer.phone) {
        smsSent = await sendSMSReceipt({ phone: customer.phone, customerName, businessName, serviceNames, totalDollars, isManual: true })
      }
      if (customer.email) {
        emailSent = await sendEmailReceipt({ email: customer.email, customerName, businessName, services, totalDollars, isManual: true, paymentNote })
      }

      await supabase.from('payments').update({ sms_sent: smsSent, email_sent: emailSent }).eq('id', jobId)

      return NextResponse.json({
        success: true,
        jobId,
        amount: totalDollars,
        manual: true,
        paymentMethod,
        smsSent,
        emailSent,
      })
    }

    const stripeAccountId = company?.stripe_account_id
    if (!stripeAccountId) {
      return NextResponse.json({ error: 'Business Stripe account not connected' }, { status: 400 })
    }

    if (!customer.stripe_customer_id || !customer.stripe_payment_method) {
      return NextResponse.json({ error: 'Customer has no card or bank account on file' }, { status: 402 })
    }

    let paymentIntent
    let breakdown
    try {
      const charged = await chargeCustomerOnFile({
        customer,
        company: { id: company?.id || job.business_id, name: businessName, stripe_account_id: stripeAccountId },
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
        .update({ payment_status: 'failed' })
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
        .update({ payment_status: 'failed', stripe_charge_id: paymentIntent.id })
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

    let smsSent = false
    let emailSent = false

    if (customer.phone) {
      smsSent = await sendSMSReceipt({ phone: customer.phone, customerName, businessName, serviceNames, totalDollars, surchargeAmount: breakdown.surchargeAmountCents / 100, isManual: false })
    }
    if (customer.email) {
      emailSent = await sendEmailReceipt({ email: customer.email, customerName, businessName, services, totalDollars, surchargeAmount: breakdown.surchargeAmountCents / 100, isManual: false })
    }

    await supabase.from('payments').update({ sms_sent: smsSent, email_sent: emailSent }).eq('id', jobId)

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
      smsSent,
      emailSent,
    })
  } catch (err: any) {
    if (err.type === 'StripeCardError') {
      return NextResponse.json({ error: `Card declined: ${err.message}`, code: err.code }, { status: 402 })
    }
    console.error('Complete scheduled job error:', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
