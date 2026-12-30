export const SMS_MONTHLY_CAP = 300

export function reminderMessage(businessName: string, timeLabel: string) {
  return `${businessName} reminder: your visit is tomorrow at ${timeLabel}.`
}

export function onTheWayMessage(businessName: string, minutes?: number | null) {
  if (minutes === 15 || minutes === 30 || minutes === 45) {
    return `${businessName} is on the way. Arriving in about ${minutes} min.`
  }
  return `${businessName} is on the way.`
}

export function chooseCustomerChannel(customer: {
  email?: string | null
  phone?: string | null
  sms_opt_in?: boolean | null
}, options: { allowSms: boolean; smsCount: number; smsCap?: number }) {
  const cap = options.smsCap ?? SMS_MONTHLY_CAP
  const canSms = Boolean(options.allowSms && customer.phone && customer.sms_opt_in && options.smsCount < cap)
  if (canSms) return { channel: 'sms' as const, fallback: false }
  if (customer.email) return { channel: 'email' as const, fallback: Boolean(customer.phone && customer.sms_opt_in && options.smsCount >= cap) }
  return { channel: null, fallback: false, reason: 'No phone with text permission or email is on file for this customer.' }
}

export function smsMonthKey(now = new Date()) {
  return now.toISOString().slice(0, 7)
}
