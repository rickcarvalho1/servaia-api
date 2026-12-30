import { createAdminClient } from '@/lib/supabase/server'
import { sendEmail, sendSMS } from '@/lib/notifications'
import { formatBusinessTime, resolveTimeZone, todayKey, addDaysKey } from '@/lib/timezone'
import { chooseCustomerChannel, deliverVisitMessage, onTheWayMessage, reminderMessage, smsIsEnabled, smsMonthKey, SMS_MONTHLY_CAP } from '@/lib/visit-messages'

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
  const { data: existing } = await admin.from('visit_messages').select('id, channel, body, created_at').eq('payment_id', params.paymentId).eq('kind', params.kind).maybeSingle()
  if (existing && existing.channel !== 'pending') return { ok: true as const, already: true, channel: existing.channel, body: existing.body }
  if (existing?.channel === 'pending') {
    const age = Date.now() - new Date(existing.created_at || 0).getTime()
    if (age < 2 * 60 * 1000) return { ok: false as const, error: 'That message is already being sent.' }
    await admin.from('visit_messages').delete().eq('id', existing.id).eq('channel', 'pending')
  }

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
  const allowSms = smsIsEnabled() && (params.kind === 'on_the_way' || company?.sms_reminders_enabled === true)
  const choice = chooseCustomerChannel(customer || {}, { allowSms, smsCount: usage.smsCount, smsCap: SMS_MONTHLY_CAP, smsEnabled: smsIsEnabled() })

  if (!choice.channel) {
    return { ok: false as const, error: choice.reason || 'No phone with text permission or email is on file for this customer.', channel: 'none' as const }
  }

  const { data: claimed, error: claimError } = await admin.from('visit_messages').insert({
    business_id: job.business_id,
    payment_id: job.id,
    kind: params.kind,
    channel: 'pending',
    body,
  }).select('id').maybeSingle()
  if (claimError || !claimed) {
    const { data: raced } = await admin.from('visit_messages').select('channel, body').eq('payment_id', job.id).eq('kind', params.kind).maybeSingle()
    if (raced && raced.channel !== 'pending') return { ok: true as const, already: true, channel: raced.channel, body: raced.body }
    return { ok: false as const, error: 'That message is already being sent.' }
  }

  const subject = params.kind === 'reminder' ? 'Visit reminder' : 'On the way'
  let delivered: { delivered: boolean; channel: 'sms' | 'email' | null; fallback: boolean }
  if (skipSend()) {
    delivered = { delivered: true, channel: choice.channel, fallback: choice.fallback }
  } else {
    delivered = await deliverVisitMessage({
      channel: choice.channel,
      phone: customer?.phone,
      email: customer?.email,
      body,
      subject,
      sendSms: (args) => sendSMS({ ...args, skipFooter: true }),
      sendEmail: sendEmail,
    })
  }

  if (!delivered.delivered || !delivered.channel) {
    await admin.from('visit_messages').delete().eq('id', claimed.id)
    return { ok: false as const, error: 'Could not send that message.' }
  }

  await admin.from('visit_messages').update({ channel: delivered.channel }).eq('id', claimed.id)
  if (delivered.channel === 'sms') await bumpUsage(job.business_id, 'sms_count')
  if (delivered.fallback || choice.fallback) await bumpUsage(job.business_id, 'email_fallback_count')
  return { ok: true as const, already: false, channel: delivered.channel, body, fallback: delivered.fallback || choice.fallback }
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
