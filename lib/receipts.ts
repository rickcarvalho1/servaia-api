import { createAdminClient } from '@/lib/supabase/server'
import { sendEmail, sendSMS } from '@/lib/notifications'
import {
  ownerDailySummary,
  ownerDisputeEmail,
  ownerEachPayment,
  receiptEmailHtml,
  receiptEmailSubject,
  receiptSms,
  type ReceiptKind,
} from '@/lib/receipt-copy'
import { getCompanyPlan } from '@/lib/company'
import { receiptFromName } from '@/lib/email'
import { smsIsEnabled } from '@/lib/visit-messages'

function skipSend(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.SERVAIA_SKIP_SEND === '1' || process.env.LOCAL_FAKE_DATA === '1'
}

export async function sendCustomerReceipt(params: {
  businessId: string
  customerId: string
  paymentId: string
  kind: ReceiptKind
  amount: string
  services: string
  date: string
  paidHow?: string | null
  cardBrand?: string | null
  cardLast4?: string | null
  resend?: boolean
}) {
  const admin = createAdminClient()
  const company = await getCompanyPlan(params.businessId)
  const { data: customer } = await admin
    .from('customers')
    .select('full_name, name, email, phone, sms_opt_in, card_brand, card_last4')
    .eq('id', params.customerId)
    .maybeSingle()

  const input = {
    kind: params.kind,
    customerName: customer?.full_name || customer?.name || 'Customer',
    businessName: company?.company_name || company?.name || 'Your service provider',
    services: params.services,
    amount: params.amount,
    date: params.date,
    paidHow: params.paidHow,
    cardBrand: params.cardBrand || customer?.card_brand,
    cardLast4: params.cardLast4 || customer?.card_last4,
    tipUrl: null as string | null,
    policyLine: null as string | null,
    contactEmail: company?.owner_email || null,
    contactPhone: company?.owner_phone || null,
  }

  if (params.kind === 'card' && params.services !== 'Tip') {
    const { data: tipSettings } = await admin.from('service_companies').select('tips_enabled').eq('id', params.businessId).maybeSingle()
    const { data: paid } = await admin.from('payments').select('tip_amount, payment_status').eq('id', params.paymentId).maybeSingle()
    if (tipSettings?.tips_enabled !== false && Number(paid?.tip_amount || 0) <= 0 && ['charged', 'succeeded', 'paid'].includes(String(paid?.payment_status || ''))) {
      const { tipLinkForPayment } = await import('@/lib/tip-server')
      input.tipUrl = await tipLinkForPayment(params.paymentId)
    }
  }

  if (params.kind === 'card') {
    const { data: cancelSettings } = await admin
      .from('service_companies')
      .select('name, company_name, cancellation_fee_enabled, cancellation_fee_type, cancellation_fee_amount, cancellation_notice_hours')
      .eq('id', params.businessId)
      .maybeSingle()
    const { cancellationPolicyLine } = await import('@/lib/cancellation')
    input.policyLine = cancellationPolicyLine(cancelSettings?.company_name || cancelSettings?.name || company?.company_name || company?.name || 'Your service provider', cancelSettings || {})
  }

  const channels: Array<'sms' | 'email'> = []
  if (customer?.email) channels.push('email')
  if (smsIsEnabled() && customer?.phone && customer?.sms_opt_in) channels.push('sms')

  for (const channel of channels) {
    if (!params.resend) {
      const { data: existing } = await admin
        .from('receipt_deliveries')
        .select('id, status')
        .eq('payment_id', params.paymentId)
        .eq('kind', params.kind)
        .eq('channel', channel)
        .maybeSingle()
      if (existing) {
        if (channel === 'email' && existing.status === 'sent') {
          await markReceiptEmailSent(admin, params.paymentId)
        }
        continue
      }
    }

    let status: 'sent' | 'failed' | 'skipped' = 'skipped'
    let error: string | null = null
    try {
      if (skipSend()) {
        status = 'skipped'
        error = 'Messages are not sent in local testing'
      } else if (channel === 'email' && customer?.email) {
        const result = await sendEmail({
          to: customer.email,
          subject: receiptEmailSubject(input),
          html: receiptEmailHtml(input),
          fromName: receiptFromName(input.businessName),
          replyTo: input.contactEmail,
        })
        status = result.success ? 'sent' : 'failed'
        error = result.error || null
      } else if (channel === 'sms' && customer?.phone) {
        const result = await sendSMS({ to: customer.phone, body: receiptSms(input), skipFooter: true })
        status = result.success ? 'sent' : 'failed'
        error = result.error || null
        if (!result.success && customer.email) {
          const mail = await sendEmail({
            to: customer.email,
            subject: receiptEmailSubject(input),
            html: receiptEmailHtml(input),
            fromName: receiptFromName(input.businessName),
            replyTo: input.contactEmail,
          })
          if (mail.success) {
            status = 'sent'
            error = `SMS failed, emailed instead: ${result.error || 'send failed'}`
          }
        }
      }
    } catch (err) {
      status = 'failed'
      error = err instanceof Error ? err.message : 'Send failed'
    }

    const { data: prior } = await admin
      .from('receipt_deliveries')
      .select('id')
      .eq('payment_id', params.paymentId)
      .eq('kind', params.kind)
      .eq('channel', channel)
      .maybeSingle()
    if (prior?.id) {
      await admin.from('receipt_deliveries').update({ status, error }).eq('id', prior.id)
    } else {
      await admin.from('receipt_deliveries').insert({
        business_id: params.businessId,
        payment_id: params.paymentId,
        kind: params.kind,
        channel,
        status,
        error,
      })
    }

    if (channel === 'email' && status === 'sent') {
      await markReceiptEmailSent(admin, params.paymentId)
    }
  }
}

async function markReceiptEmailSent(admin: ReturnType<typeof createAdminClient>, paymentId: string) {
  await admin.from('payments').update({ email_sent: true }).eq('id', paymentId)
  await admin.from('payments').update({ email_sent: true }).eq('quote_id', paymentId)
}

export async function recordOwnerActivity(params: {
  businessId: string
  paymentId?: string | null
  kind: string
  label: string
  amount?: number | null
}) {
  const admin = createAdminClient()
  if (params.paymentId && params.kind === 'paid') {
    const { data: existing } = await admin
      .from('owner_activity')
      .select('id')
      .eq('business_id', params.businessId)
      .eq('payment_id', params.paymentId)
      .eq('kind', 'paid')
      .maybeSingle()
    if (existing) return
  }
  await admin.from('owner_activity').insert({
    business_id: params.businessId,
    payment_id: params.paymentId || null,
    kind: params.kind,
    label: params.label,
    amount: params.amount ?? null,
  })

  const company = await getCompanyPlan(params.businessId)
  const notice = company?.payment_notice || 'daily'
  if (params.kind === 'paid' && notice === 'every' && company?.owner_email && !skipSend()) {
    const mail = ownerEachPayment(company.company_name || company.name || 'Servaia', params.label, Number(params.amount || 0).toFixed(2))
    await sendEmail({ to: company.owner_email, subject: mail.subject, html: mail.html })
  }
}

export async function notifyOwnerDispute(businessId: string, customerName: string, amount: string, paymentId: string) {
  const company = await getCompanyPlan(businessId)
  const admin = createAdminClient()
  const { data: existing } = await admin
    .from('owner_notice_log')
    .select('id')
    .eq('business_id', businessId)
    .eq('kind', 'dispute')
    .eq('notice_key', paymentId)
    .maybeSingle()
  if (existing) return
  await admin.from('owner_notice_log').insert({ business_id: businessId, kind: 'dispute', notice_key: paymentId })
  if (company?.owner_email && !skipSend()) {
    const mail = ownerDisputeEmail(customerName, amount)
    await sendEmail({ to: company.owner_email, subject: mail.subject, html: mail.html })
  }
}

export async function sendDailyOwnerSummaries(_dayKey?: string) {
  const admin = createAdminClient()
  const { resolveTimeZone, todayKey, startOfZonedDay, addDaysKey } = await import('@/lib/timezone')
  const { data: companies } = await admin.from('service_companies').select('id, name, company_name, owner_email, payment_notice, timezone')
  let sent = 0
  for (const company of companies || []) {
    if ((company.payment_notice || 'daily') !== 'daily' || !company.owner_email) continue
    const timeZone = resolveTimeZone(company.timezone)
    const dayKey = addDaysKey(todayKey(timeZone), -1)
    const start = startOfZonedDay(dayKey, timeZone).toISOString()
    const end = startOfZonedDay(addDaysKey(dayKey, 1), timeZone).toISOString()
    const { data: rows } = await admin
      .from('owner_activity')
      .select('label, amount, created_at, kind')
      .eq('business_id', company.id)
      .eq('kind', 'paid')
      .gte('created_at', start)
      .lt('created_at', end)
    if (!rows?.length) continue
    const { data: already } = await admin
      .from('owner_notice_log')
      .select('id')
      .eq('business_id', company.id)
      .eq('kind', 'daily')
      .eq('notice_key', dayKey)
      .maybeSingle()
    if (already) continue
    const total = rows.reduce((sum: number, row: any) => sum + Number(row.amount || 0), 0).toFixed(2)
    await admin.from('owner_notice_log').insert({ business_id: company.id, kind: 'daily', notice_key: dayKey })
    if (!skipSend()) {
      const mail = ownerDailySummary(company.company_name || company.name || 'Servaia', rows.map((row: any) => `${row.label} — $${Number(row.amount || 0).toFixed(2)}`), total)
      await sendEmail({ to: company.owner_email, subject: mail.subject, html: mail.html })
    }
    sent += 1
  }
  return { sent }
}
