import { smsIsEnabled } from '@/lib/visit-messages'

export type CustomerContactInput = {
  email?: string | null
  phone?: string | null
}

export type CustomerContactResult =
  | { ok: true; email: string | null; phone: string | null }
  | { ok: false; error: string }

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function customerSmsEnabled(value?: string) {
  return smsIsEnabled(value)
}

export function normalizeEmail(value?: string | null) {
  return String(value || '').trim().toLowerCase()
}

export function normalizePhone(value?: string | null) {
  return String(value || '').trim()
}

export function isValidEmail(value?: string | null) {
  const email = normalizeEmail(value)
  return Boolean(email) && EMAIL_PATTERN.test(email)
}

export function customerContactHint(smsEnabled = customerSmsEnabled()) {
  if (smsEnabled) {
    return 'Add a phone number or email. Email is how receipts, quotes, and card links are sent until texting is fully on.'
  }
  return 'Email is how your customer gets receipts, quotes, and the link to save their card.'
}

export function validateCustomerContact(
  input: CustomerContactInput,
  smsEnabled = customerSmsEnabled(),
): CustomerContactResult {
  const email = normalizeEmail(input.email)
  const phone = normalizePhone(input.phone)

  if (email && !isValidEmail(email)) {
    return { ok: false, error: 'Enter a valid email address.' }
  }

  if (!smsEnabled) {
    if (!email) {
      return { ok: false, error: 'Email is required so your customer can get receipts and the card link.' }
    }
    return { ok: true, email, phone: phone || null }
  }

  if (!email && !phone) {
    return { ok: false, error: 'Add a phone number or email.' }
  }

  return { ok: true, email: email || null, phone: phone || null }
}

export function customerHasEmail(customer?: { email?: string | null } | null) {
  return Boolean(normalizeEmail(customer?.email))
}

export function missingCustomerEmailMessage(kind: 'receipt' | 'quote' | 'card' | 'reminder' = 'card') {
  if (kind === 'receipt') {
    return 'This customer has no email on file, so the receipt could not be sent. Add an email on their page, then resend.'
  }
  if (kind === 'quote') {
    return 'This customer has no email on file, so the quote could not be emailed. Copy the link and share it yourself, or add an email on their page.'
  }
  if (kind === 'reminder') {
    return 'This customer has no email on file, so the reminder could not be sent. Add an email on their page.'
  }
  return 'This customer has no email on file, so the card link could not be emailed. Copy the link or show the card code, or add an email on their page.'
}

export function customerCardLabel(customer: {
  card_status?: string | null
  payment_method?: string | null
  card_link_sent_at?: string | null
}) {
  if (customer.card_status === 'active' || customer.card_status === 'authorized') return 'Card saved'
  if (customer.payment_method === 'cash_check') return 'Cash'
  if (customer.payment_method === 'invoice') return 'Invoice'
  if (customer.card_link_sent_at) return 'Link sent'
  return 'No card'
}

export function shouldAutoEmailCardLink(customer: {
  email?: string | null
  payment_method?: string | null
}) {
  const method = customer.payment_method || 'card'
  return method === 'card' && customerHasEmail(customer)
}
