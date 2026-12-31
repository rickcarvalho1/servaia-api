export const SMS_OPT_IN_TEXT_VERSION = '2026-12-30'

export const SMS_OPT_IN_LABEL = 'Text me updates from Servaia (optional).'

export function smsOptInBody(businessName: string) {
  return `I agree to receive text messages from Servaia, sent for ${businessName}, at the mobile number on file. These are receipts, refund notices, visit reminders, and "on the way" updates. Message frequency varies. Message and data rates may apply. Reply HELP for help or STOP to opt out. Consent is not a condition of saving a card or any purchase.`
}

export function smsConfirmationText(businessName: string) {
  return `Servaia: You're signed up for ${businessName} updates: receipts, refunds, visit reminders and on-the-way alerts. Msg frequency varies. Msg & data rates may apply. Reply HELP for help, STOP to opt out.`
}

export const SMS_HELP_REPLY =
  'Servaia account updates: Help at support@servaiapay.com or (603) 207-8782. Msg & data rates may apply. Reply STOP to opt out.'

export const SMS_STOP_REPLY =
  "Servaia: You're unsubscribed and will get no more texts from this number. Reply START to resubscribe."

export const SMS_START_REPLY =
  "Servaia: You're resubscribed to Servaia account updates. Msg frequency varies. Msg & data rates may apply. Reply HELP for help, STOP to opt out."

export const SMS_FOOTER = 'Sent via Servaia.'

const STOP_WORDS = new Set(['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT'])
const START_WORDS = new Set(['START', 'YES', 'UNSTOP'])
const HELP_WORDS = new Set(['HELP', 'INFO'])

export function smsKeyword(body?: string | null): 'stop' | 'start' | 'help' | null {
  const word = String(body || '').trim().toUpperCase().replace(/[^A-Z]/g, '')
  if (STOP_WORDS.has(word)) return 'stop'
  if (START_WORDS.has(word)) return 'start'
  if (HELP_WORDS.has(word)) return 'help'
  return null
}

export function digitsOnly(phone?: string | null) {
  return String(phone || '').replace(/\D/g, '')
}

export function phonesMatch(a?: string | null, b?: string | null) {
  const left = digitsOnly(a)
  const right = digitsOnly(b)
  if (!left || !right) return false
  if (left === right) return true
  return left.slice(-10) === right.slice(-10) && left.slice(-10).length === 10
}

export function toE164(phone?: string | null): string | null {
  const raw = String(phone || '').trim()
  const digits = digitsOnly(raw)
  if (digits.length === 10) return `+1${digits}`
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`
  if (raw.startsWith('+') && digits.length >= 10 && digits.length <= 15) return `+${digits}`
  return null
}

export function withSmsFooter(body: string) {
  const text = body.trim()
  if (text.endsWith(SMS_FOOTER)) return text
  return `${text} ${SMS_FOOTER}`
}

export function prospectSmsEnabled(value = process.env.PROSPECT_SMS_ENABLED) {
  return value === '1' || value === 'true'
}

export function ownerWelcomeSmsEnabled(value = process.env.OWNER_WELCOME_SMS_ENABLED) {
  return value === '1' || value === 'true'
}
