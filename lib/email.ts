const DEFAULT_FROM_EMAIL = 'noreply@servaiapay.com'
const DEFAULT_SUPPORT_EMAIL = 'support@servaiapay.com'

export function getFromEmail(): string {
  return process.env.RESEND_FROM_EMAIL?.trim() || DEFAULT_FROM_EMAIL
}

export function getSupportEmail(): string {
  return process.env.SUPPORT_EMAIL?.trim() || DEFAULT_SUPPORT_EMAIL
}

export function getFromHeader(displayName = 'Servaia'): string {
  return `${displayName} <${getFromEmail()}>`
}
