import crypto from 'crypto'
import { createAdminClient } from '@/lib/supabase/server'
import { sendEmail } from '@/lib/notifications'
import { appUrl, getCompanyPlan } from '@/lib/company'
import { isProActive } from '@/lib/pro'
import { nextRetryAt } from '@/lib/retries'

export async function createPaymentUpdateToken(customerId: string): Promise<string> {
  const admin = createAdminClient()
  const token = crypto.randomBytes(32).toString('hex')
  const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000)
  await admin.from('auth_tokens').upsert(
    {
      token,
      customer_id: customerId,
      expires_at: expiresAt.toISOString(),
      used: false,
    },
    { onConflict: 'customer_id' },
  )
  return token
}

export async function maybeSendReviewRequest(params: {
  businessId: string
  customerId: string
  paymentId?: string | null
  amountDollars: string
}) {
  const company = await getCompanyPlan(params.businessId)
  if (!company || !isProActive(company)) return { sent: false }
  if (!company.review_requests_enabled || !company.google_review_url) return { sent: false }

  const admin = createAdminClient()
  if (params.paymentId) {
    const { data: payment } = await admin
      .from('payments')
      .select('id, review_request_sent_at')
      .eq('id', params.paymentId)
      .maybeSingle()
    if (payment?.review_request_sent_at) return { sent: false }
  }

  const { data: customer } = await admin
    .from('customers')
    .select('full_name, name, email')
    .eq('id', params.customerId)
    .maybeSingle()

  if (!customer?.email) return { sent: false }

  const businessName = company.company_name || company.name || 'your service provider'
  const customerName = customer.full_name || customer.name || 'there'
  const result = await sendEmail({
    to: customer.email,
    subject: `How did ${businessName} do?`,
    html: `
      <div style="font-family:ui-sans-serif,system-ui,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;">
        <p>Hi ${customerName},</p>
        <p>Thank you for choosing <strong>${businessName}</strong>. Your payment of $${params.amountDollars} went through.</p>
        <p>If you have a minute, a Google review helps other neighbors find them.</p>
        <p><a href="${company.google_review_url}" style="display:inline-block;background:#0E1117;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700;">Leave a Google review</a></p>
        <p style="color:#6B7490;font-size:13px;">This note was sent by Servaia on behalf of ${businessName}.</p>
      </div>
    `,
  })

  if (result.success && params.paymentId) {
    await admin
      .from('payments')
      .update({ review_request_sent_at: new Date().toISOString() })
      .eq('id', params.paymentId)
  }

  return { sent: result.success }
}

export async function handleSuccessfulCharge(params: {
  businessId: string
  customerId: string
  paymentId?: string | null
  amountDollars: string
}) {
  if (params.paymentId) {
    try {
      const admin = createAdminClient()
      const { data: payment } = await admin
        .from('payments')
        .select('id, payment_status, completed_at, job_services(name)')
        .eq('id', params.paymentId)
        .maybeSingle()
      const status = String(payment?.payment_status || '')
      if (payment && ['charged', 'succeeded', 'paid'].includes(status)) {
        const { sendCustomerReceipt, recordOwnerActivity } = await import('@/lib/receipts')
        const services = (payment.job_services || []).map((line: { name?: string }) => line.name).filter(Boolean).join(', ') || 'Service'
        const date = payment.completed_at
          ? new Date(payment.completed_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
          : new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
        await sendCustomerReceipt({
          businessId: params.businessId,
          customerId: params.customerId,
          paymentId: params.paymentId,
          kind: 'card',
          amount: params.amountDollars,
          services,
          date,
        })
        await recordOwnerActivity({
          businessId: params.businessId,
          paymentId: params.paymentId,
          kind: 'paid',
          label: 'Payment received',
          amount: Number(params.amountDollars),
        })
      }
    } catch (err) {
      console.error('Receipt or owner notice failed after a successful charge', err)
    }
  }
  await maybeSendReviewRequest(params)
}

export async function enqueueFailedPayment(params: {
  businessId: string
  customerId: string
  paymentId?: string | null
  source: string
  sourceId?: string | null
  amountCents: number
  description: string
  errorMessage: string
}) {
  const company = await getCompanyPlan(params.businessId)
  const admin = createAdminClient()
  const failedAt = new Date()
  const retryAt = company && isProActive(company) ? nextRetryAt(failedAt, 0) : null

  const { data: existing } = await admin
    .from('payment_retries')
    .select('id')
    .eq('business_id', params.businessId)
    .eq('customer_id', params.customerId)
    .eq('source', params.source)
    .eq('status', 'pending')
    .maybeSingle()

  if (!existing) {
    await admin.from('payment_retries').insert({
      business_id: params.businessId,
      customer_id: params.customerId,
      payment_id: params.paymentId || null,
      source: params.source,
      source_id: params.sourceId || null,
      amount_cents: params.amountCents,
      description: params.description,
      attempt_count: 0,
      next_retry_at: retryAt?.toISOString() || null,
      status: retryAt ? 'pending' : 'exhausted',
      last_error: params.errorMessage,
    })
  }

  await notifyFailedPayment({
    businessId: params.businessId,
    customerId: params.customerId,
    amountCents: params.amountCents,
    description: params.description,
    errorMessage: params.errorMessage,
    willRetry: Boolean(retryAt),
  })
}

export async function notifyFailedPayment(params: {
  businessId: string
  customerId: string
  amountCents: number
  description: string
  errorMessage: string
  willRetry: boolean
}) {
  const company = await getCompanyPlan(params.businessId)
  const admin = createAdminClient()
  const { data: customer } = await admin
    .from('customers')
    .select('full_name, name, email')
    .eq('id', params.customerId)
    .maybeSingle()

  const businessName = company?.company_name || company?.name || 'Servaia'
  const customerName = customer?.full_name || customer?.name || 'Customer'
  const amount = (params.amountCents / 100).toFixed(2)
  const token = await createPaymentUpdateToken(params.customerId)
  const updateLink = `${appUrl()}/authorize/${token}`

  if (company?.owner_email) {
    await sendEmail({
      to: company.owner_email,
      subject: `Payment failed for ${customerName} — $${amount}`,
      html: `
        <div style="font-family:ui-sans-serif,system-ui,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;">
          <p>A payment for <strong>${customerName}</strong> did not go through.</p>
          <p>${params.description}<br/>Amount: $${amount}<br/>Reason: ${params.errorMessage}</p>
          <p>${params.willRetry ? 'Servaia will retry this payment automatically.' : 'Automatic retries are available on Servaia Pro.'}</p>
          <p>The customer was sent a link to update the payment method on file.</p>
        </div>
      `,
    })
  }

  if (customer?.email) {
    await sendEmail({
      to: customer.email,
      subject: `${businessName}: please update your payment method`,
      html: `
        <div style="font-family:ui-sans-serif,system-ui,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;">
          <p>Hi ${customerName},</p>
          <p>${businessName} could not charge the payment method on file for $${amount}.</p>
          <p>Please update your card or bank account so service billing can continue.</p>
          <p><a href="${updateLink}" style="display:inline-block;background:#0E1117;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700;">Update payment method</a></p>
          <p style="color:#6B7490;font-size:13px;">This link expires in 72 hours.</p>
        </div>
      `,
    })
  }
}
