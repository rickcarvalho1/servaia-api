export const SMS_MONTHLY_CAP = 300

export function reminderMessage(businessName: string, timeLabel: string) {
  return `${businessName} reminder: your visit is tomorrow at ${timeLabel}. Sent via Servaia.`
}

export function onTheWayMessage(businessName: string, minutes?: number | null) {
  if (minutes === 15 || minutes === 30 || minutes === 45) {
    return `${businessName} is on the way. Arriving in about ${minutes} min. Sent via Servaia.`
  }
  return `${businessName} is on the way. Sent via Servaia.`
}

export function smsIsEnabled(value = process.env.SMS_ENABLED) {
  return value === '1' || value === 'true'
}

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function visitEmailHtml(body: string) {
  return `<p>${escapeHtml(body)}</p>`
}

export async function deliverVisitMessage(input: {
  channel: 'sms' | 'email'
  phone?: string | null
  email?: string | null
  body: string
  subject: string
  sendSms: (args: { to: string; body: string }) => Promise<{ success: boolean }>
  sendEmail: (args: { to: string; subject: string; html: string }) => Promise<{ success: boolean }>
}): Promise<{ delivered: boolean; channel: 'sms' | 'email' | null; fallback: boolean }> {
  if (input.channel === 'sms' && input.phone) {
    try {
      const sms = await input.sendSms({ to: input.phone, body: input.body })
      if (sms.success) return { delivered: true, channel: 'sms', fallback: false }
    } catch {
      // Fall through to email when texting fails.
    }
    if (!input.email) return { delivered: false, channel: null, fallback: false }
    try {
      const mail = await input.sendEmail({ to: input.email, subject: input.subject, html: visitEmailHtml(input.body) })
      return { delivered: Boolean(mail.success), channel: mail.success ? 'email' : null, fallback: Boolean(mail.success) }
    } catch {
      return { delivered: false, channel: null, fallback: false }
    }
  }
  if (input.email) {
    try {
      const mail = await input.sendEmail({ to: input.email, subject: input.subject, html: visitEmailHtml(input.body) })
      return { delivered: Boolean(mail.success), channel: mail.success ? 'email' : null, fallback: false }
    } catch {
      return { delivered: false, channel: null, fallback: false }
    }
  }
  return { delivered: false, channel: null, fallback: false }
}

export function chooseCustomerChannel(customer: {
  email?: string | null
  phone?: string | null
  sms_opt_in?: boolean | null
}, options: { allowSms: boolean; smsCount: number; smsCap?: number; smsEnabled?: boolean }) {
  const cap = options.smsCap ?? SMS_MONTHLY_CAP
  const smsEnabled = options.smsEnabled ?? smsIsEnabled()
  const canSms = Boolean(smsEnabled && options.allowSms && customer.phone && customer.sms_opt_in && options.smsCount < cap)
  if (canSms) return { channel: 'sms' as const, fallback: false }
  if (customer.email) return { channel: 'email' as const, fallback: Boolean(customer.phone && customer.sms_opt_in && options.smsCount >= cap) }
  if (customer.phone && !smsEnabled) {
    return { channel: null, fallback: false, reason: 'This customer has a phone number but no email. Add an email so reminders can be sent. Texting is not on yet.' }
  }
  return { channel: null, fallback: false, reason: 'No email is on file for this customer. Add an email so reminders can be sent.' }
}

export function smsMonthKey(now = new Date()) {
  return now.toISOString().slice(0, 7)
}
