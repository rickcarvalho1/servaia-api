const DEFAULT_FROM_EMAIL = 'noreply@servaiapay.com'
const DEFAULT_SUPPORT_EMAIL = 'support@servaiapay.com'

export function getFromEmail(): string {
  return process.env.RESEND_FROM_EMAIL?.trim() || DEFAULT_FROM_EMAIL
}

export function getSupportEmail(): string {
  return process.env.SUPPORT_EMAIL?.trim() || DEFAULT_SUPPORT_EMAIL
}

export function getFromHeader(displayName = 'Servaia'): string {
  const safe = String(displayName || 'Servaia').replace(/["<>]/g, '').trim() || 'Servaia'
  return `"${safe}" <${getFromEmail()}>`
}

export function receiptFromName(businessName?: string | null): string {
  const name = String(businessName || '').trim()
  return name ? `${name} via Servaia` : 'Servaia'
}
