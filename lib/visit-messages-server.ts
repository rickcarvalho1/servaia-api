import { createAdminClient } from '@/lib/supabase/server'
import { sendEmail, sendSMS } from '@/lib/notifications'
import { formatBusinessTime, resolveTimeZone, todayKey, addDaysKey } from '@/lib/timezone'
import { chooseCustomerChannel, onTheWayMessage, reminderMessage, smsMonthKey, SMS_MONTHLY_CAP } from '@/lib/visit-messages'

function skipSend() {
  return process.env.NODE_ENV !== 'production' || process.env.SERVAIA_SKIP_SEND === '1' || process.env.LOCAL_FAKE_DATA === '1'
}

async function usageFor(businessId: string) {
  const admin = createAdminClient()
  const month = smsMonthKey()
  const { data } = await admin.from('sms_usage_monthly').select('sms_count, email_fallback_count').eq('business_id', businessId).eq('month', month).maybeSingle()
  return { month, smsCount: Number(data?.sms_count || 0), emailFallback: Number(data?.email_fallback_count || 0) }
}

async function bumpUsage(businessId: string, field: 'sms_count' | 'email_fallback_count') {
  const admin = createAdminClient()
  const current = await usageFor(businessId)
  const next = {
    business_id: businessId,
    month: current.month,
    sms_count: current.smsCount + (field === 'sms_count' ? 1 : 0),
    email_fallback_count: current.emailFallback + (field === 'email_fallback_count' ? 1 : 0),
    updated_at: new Date().toISOString(),
  }
  await admin.from('sms_usage_monthly').upsert(next)
}

export async function sendVisitMessage(params: {
  paymentId: string
  kind: 'reminder' | 'on_the_way'
  minutes?: number | null
}) {
  const admin = createAdminClient()
  const { data: existing } = await admin.from('visit_messages').select('id, channel, body').eq('payment_id', params.paymentId).eq('kind', params.kind).maybeSingle()
  if (existing) return { ok: true as const, already: true, channel: existing.channel, body: existing.body }

  const { data: job } = await admin
    .from('payments')
    .select('id, business_id, customer_id, scheduled_for, job_status, customers(full_name, name, email, phone, sms_opt_in)')
    .eq('id', params.paymentId)
    .maybeSingle()
  if (!job || job.job_status !== 'scheduled') return { ok: false as const, error: 'That visit is not scheduled.' }

  const { data: company } = await admin
    .from('service_companies')
    .select('name, company_name, timezone, day_before_reminders, sms_reminders_enabled, on_the_way_enabled')
    .eq('id', job.business_id)
    .maybeSingle()
  if (params.kind === 'reminder' && company?.day_before_reminders === false) {
    return { ok: false as const, error: 'Day-before reminders are off.' }
  }
  if (params.kind === 'on_the_way' && company?.on_the_way_enabled === false) {
    return { ok: false as const, error: 'On the way messages are off.' }
  }

  const { data: customer } = await admin
    .from('customers')
    .select('full_name, name, email, phone, sms_opt_in')
    .eq('id', job.customer_id)
    .maybeSingle()
  const businessName = company?.company_name || company?.name || 'Your service provider'
  const timeZone = resolveTimeZone(company?.timezone)
  const body = params.kind === 'reminder'
    ? reminderMessage(businessName, formatBusinessTime(job.scheduled_for, timeZone))
    : onTheWayMessage(businessName, params.minutes)
  const usage = await usageFor(job.business_id)
  const allowSms = params.kind === 'on_the_way' || company?.sms_reminders_enabled === true
  const choice = chooseCustomerChannel(customer || {}, { allowSms, smsCount: usage.smsCount, smsCap: SMS_MONTHLY_CAP })

  if (!choice.channel) {
    return { ok: false as const, error: choice.reason || 'No phone with text permission or email is on file for this customer.', channel: 'none' as const }
  }

  if (!skipSend()) {
    if (choice.channel === 'sms' && customer?.phone) await sendSMS({ to: customer.phone, body })
    if (choice.channel === 'email' && customer?.email) {
      await sendEmail({ to: customer.email, subject: params.kind === 'reminder' ? 'Visit reminder' : 'On the way', html: `<p>${body}</p>` })
    }
  }

  const { error } = await admin.from('visit_messages').insert({
    business_id: job.business_id,
    payment_id: job.id,
    kind: params.kind,
    channel: choice.channel,
    body,
  })
  if (error) return { ok: true as const, already: true, channel: choice.channel, body }
  if (choice.channel === 'sms') await bumpUsage(job.business_id, 'sms_count')
  if (choice.fallback) await bumpUsage(job.business_id, 'email_fallback_count')
  return { ok: true as const, already: false, channel: choice.channel, body, fallback: choice.fallback }
}

export async function sendDueReminders(now = new Date()) {
  const admin = createAdminClient()
  const { data: companies } = await admin.from('service_companies').select('id, timezone, day_before_reminders').eq('day_before_reminders', true)
  let sent = 0
  for (const company of companies || []) {
    const timeZone = resolveTimeZone(company.timezone)
    const tomorrow = addDaysKey(todayKey(timeZone, now), 1)
    const { zonedDayRange } = await import('@/lib/timezone')
    const range = zonedDayRange(tomorrow, timeZone)
    const { data: jobs } = await admin
      .from('payments')
      .select('id')
      .eq('business_id', company.id)
      .eq('job_status', 'scheduled')
      .gte('scheduled_for', range.start)
      .lt('scheduled_for', range.end)
    for (const job of jobs || []) {
      const result = await sendVisitMessage({ paymentId: job.id, kind: 'reminder' })
      if (result.ok && !result.already) sent += 1
    }
  }
  return { sent }
}
