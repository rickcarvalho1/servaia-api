import crypto from 'crypto'

export const CALENDLY_URL = 'https://calendly.com/rick-tryservaia/servaia-demo-how-you-get-paid-instantly'
export const MAILING_ADDRESS = 'Servaia, PO Box 109, Hollis, NH 03049'
export const DAY5_SUBJECT = 'No more billing night'

export const DAY2_TEXT =
  "Hi [first name], it's Rick from Servaia. Your customer saves a card once, your crew taps Job Done, and the card is charged. No billing night, no chasing checks. It's free for up to 10 customers. Want to see it? Reply STOP to opt out."

export const DAY8_TEXT =
  "Hi [first name], last note from me. If you'd like to stop chasing payments, you can start free at servaiapay.com. Rick, Servaia. Reply STOP to opt out."

const STOP_KEYWORDS = new Set(['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT'])

export type ProspectOutreach = {
  id: string
  owner_name?: string | null
  phone?: string | null
  email?: string | null
  sms_consent?: boolean | null
  sms_consent_at?: string | null
  sms_consent_source?: string | null
  sms_opted_out?: boolean | null
  email_unsubscribed?: boolean | null
  sequence_active?: boolean | null
}

export type SequenceLogRow = {
  day?: number | null
  type?: string | null
  status?: string | null
}

export function firstNameFromOwner(ownerName?: string | null): string {
  const first = (ownerName || '').trim().split(/\s+/)[0]
  return first || 'there'
}

export function fillFirstName(template: string, firstName: string): string {
  return template.replaceAll('[first name]', firstName)
}

export function digitsOnly(phone?: string | null): string {
  return (phone || '').replace(/\D/g, '')
}

export function phonesMatch(a?: string | null, b?: string | null): boolean {
  const left = digitsOnly(a)
  const right = digitsOnly(b)
  if (!left || !right) return false
  if (left === right) return true
  return left.slice(-10) === right.slice(-10) && left.slice(-10).length === 10
}

export function isStopMessage(body?: string | null): boolean {
  const normalized = (body || '').trim().toUpperCase().replace(/[^A-Z]/g, '')
  return STOP_KEYWORDS.has(normalized)
}

export function hasStoredSmsConsent(prospect: ProspectOutreach | null | undefined): boolean {
  if (!prospect) return false
  if (prospect.sms_opted_out) return false
  return prospect.sms_consent === true && Boolean(prospect.sms_consent_at) && Boolean(prospect.sms_consent_source)
}

export function canSendAutomatedSms(prospect: ProspectOutreach | null | undefined): boolean {
  if (!prospect?.phone) return false
  if (prospect.sequence_active === false) return false
  return hasStoredSmsConsent(prospect)
}

export function hasLoggedEarlierContact(logs: SequenceLogRow[] | null | undefined): boolean {
  return (logs || []).some(
    (row) => row.status === 'sent' && (row.day === 0 || row.day === 2) && row.type === 'sms',
  )
}

export function alreadySentDay(logs: SequenceLogRow[] | null | undefined, day: number): boolean {
  return (logs || []).some((row) => row.day === day && row.status === 'sent')
}

export function canSendDay5Email(
  prospect: ProspectOutreach | null | undefined,
  logs: SequenceLogRow[] | null | undefined,
): { ok: true } | { ok: false; reason: string } {
  if (!prospect?.email) return { ok: false, reason: 'no_email' }
  if (prospect.email_unsubscribed) return { ok: false, reason: 'unsubscribed' }
  if (alreadySentDay(logs, 5)) return { ok: false, reason: 'duplicate' }
  if (!hasLoggedEarlierContact(logs)) return { ok: false, reason: 'no_earlier_contact' }
  return { ok: true }
}

export function isMissingOutreachSchemaError(error: { message?: string; code?: string } | null | undefined): boolean {
  const message = `${error?.code || ''} ${error?.message || ''}`.toLowerCase()
  return (
    message.includes('sms_consent') ||
    message.includes('sms_opted_out') ||
    message.includes('email_unsubscribed') ||
    message.includes('schema cache') ||
    message.includes('does not exist')
  )
}

export function isTwilioOptOutError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const value = error as { code?: number | string; status?: number | string; message?: string }
  const code = String(value.code ?? value.status ?? '')
  const message = String(value.message || '')
  return code === '21610' || message.includes('21610') || /unsubscribed|opt(?:ed)?[-\s]?out/i.test(message)
}

export function getUnsubscribeSecret(): string | null {
  const secret = process.env.UNSUBSCRIBE_SECRET?.trim()
  return secret || null
}

export function signUnsubscribeToken(prospectId: string, secret = getUnsubscribeSecret()): string | null {
  if (!secret || !prospectId) return null
  const payload = Buffer.from(JSON.stringify({ pid: prospectId, v: 1 }), 'utf8').toString('base64url')
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url')
  return `${payload}.${sig}`
}

export function verifyUnsubscribeToken(token: string | null | undefined, secret = getUnsubscribeSecret()): string | null {
  if (!token || !secret) return null
  const [payload, sig] = token.split('.')
  if (!payload || !sig) return null
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url')
  const left = Buffer.from(sig)
  const right = Buffer.from(expected)
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return null
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { pid?: string; v?: number }
    if (parsed.v !== 1 || !parsed.pid) return null
    return parsed.pid
  } catch {
    return null
  }
}

export function appBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || 'https://app.servaiapay.com').replace(/\/$/, '')
}

export function unsubscribePageUrl(token: string): string {
  return `${appBaseUrl()}/unsubscribe?token=${encodeURIComponent(token)}`
}

export function unsubscribeApiUrl(token: string): string {
  return `${appBaseUrl()}/api/unsubscribe?token=${encodeURIComponent(token)}`
}

export function buildDay5Email(params: {
  firstName: string
  unsubscribeUrl: string
}): { subject: string; html: string; text: string } {
  const startFree = `${appBaseUrl()}/get-started`
  const text = [
    `Hi ${params.firstName},`,
    'I reached out a few days ago about Servaia. Here\'s how it works:',
    '1. Your customer approves a quote or saves a card once.',
    '2. Your crew marks the job done on their phone.',
    '3. The card is charged, and the money usually reaches your bank about 2 business days later.',
    "It's free for up to 10 customers, and Pro is $99 a month. Card charges are 3.5% + 30¢ on both plans.",
    'You can start free or book a quick call using the links below.',
    `Start free: ${startFree}`,
    `Book a quick call: ${CALENDLY_URL}`,
    'Rick Carvalho, Founder',
    `Unsubscribe: ${params.unsubscribeUrl}`,
    MAILING_ADDRESS,
  ].join('\n')

  const html = `
    <div style="font-family: sans-serif; max-width: 560px; margin: 0 auto; color: #1a1a1a;">
      <p>Hi ${params.firstName},</p>
      <p>I reached out a few days ago about Servaia. Here's how it works:</p>
      <ol>
        <li>Your customer approves a quote or saves a card once.</li>
        <li>Your crew marks the job done on their phone.</li>
        <li>The card is charged, and the money usually reaches your bank about 2 business days later.</li>
      </ol>
      <p>It's free for up to 10 customers, and Pro is $99 a month. Card charges are 3.5% + 30¢ on both plans.</p>
      <p>You can start free or book a quick call using the links below.</p>
      <p>
        <a href="${startFree}">Start free</a>
        &nbsp;·&nbsp;
        <a href="${CALENDLY_URL}">Book a quick call</a>
      </p>
      <p>Rick Carvalho, Founder</p>
      <p style="color:#666;font-size:13px;">
        <a href="${params.unsubscribeUrl}">Unsubscribe</a><br>
        ${MAILING_ADDRESS}
      </p>
    </div>
  `

  return { subject: DAY5_SUBJECT, html, text }
}
