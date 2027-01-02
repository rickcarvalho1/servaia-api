import { ownerEmailHtml } from '@/lib/owner-email'

export type ReceiptKind = 'card' | 'offline' | 'refund'

export type ReceiptInput = {
  kind: ReceiptKind
  customerName: string
  businessName: string
  services: string
  amount: string
  date: string
  cardBrand?: string | null
  cardLast4?: string | null
  paidHow?: string | null
  tipUrl?: string | null
  policyLine?: string | null
  contactEmail?: string | null
  contactPhone?: string | null
}

export function receiptContactLine(input: Pick<ReceiptInput, 'businessName' | 'contactEmail' | 'contactPhone'>): string {
  const email = String(input.contactEmail || '').trim()
  const phone = String(input.contactPhone || '').trim()
  if (email && phone) return `Questions? Contact ${input.businessName} at ${email} or ${phone}.`
  if (email) return `Questions? Contact ${input.businessName} at ${email}.`
  if (phone) return `Questions? Contact ${input.businessName} at ${phone}.`
  return `Questions? Contact ${input.businessName}.`
}

export function displayCardBrand(brand?: string | null): string {
  const value = String(brand || '').trim()
  if (!value) return 'Card'
  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase()
}

export function receiptSms(input: ReceiptInput): string {
  if (input.kind === 'refund') {
    return `${input.businessName} refunded $${input.amount} for ${input.services} on ${input.date}. Sent via Servaia.`
  }
  if (input.kind === 'offline') {
    return `${input.businessName} received $${input.amount} by ${input.paidHow || 'cash'} for ${input.services} on ${input.date}. Thank you. Sent via Servaia.`
  }
  const card = input.cardBrand && input.cardLast4 ? ` ${displayCardBrand(input.cardBrand)} ending in ${input.cardLast4}` : ' the card on file'
  const tip = input.tipUrl ? ` Add a tip? ${input.tipUrl}` : ''
  const policy = input.policyLine ? ` ${input.policyLine}` : ''
  return `${input.businessName} charged $${input.amount} to${card} for ${input.services} on ${input.date}. Thank you.${tip}${policy} Sent via Servaia.`
}

export function receiptEmailSubject(input: ReceiptInput): string {
  if (input.kind === 'refund') return `Your refund from ${input.businessName}`
  return `Your receipt from ${input.businessName}`
}

export function receiptEmailHtml(input: ReceiptInput): string {
  const paidLine = input.kind === 'refund'
    ? `This payment was refunded.`
    : input.kind === 'offline'
      ? `Paid by ${input.paidHow || 'cash'}.`
      : `Paid with ${displayCardBrand(input.cardBrand)}${input.cardLast4 ? ` ending in ${input.cardLast4}` : ''}.`
  return `<!DOCTYPE html><html><body style="font-family:ui-sans-serif,system-ui,sans-serif;background:#f6f6f4;padding:32px;">
    <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:28px;">
      <p style="margin:0 0 8px;font-size:20px;font-weight:700;">${input.businessName}</p>
      <p style="margin:0 0 20px;color:#5c6370;">Hi ${input.customerName},</p>
      <p style="margin:0 0 8px;"><strong>${input.services}</strong></p>
      <p style="margin:0 0 8px;">Amount: $${input.amount}</p>
      <p style="margin:0 0 8px;">Date: ${input.date}</p>
      <p style="margin:0 0 20px;">${paidLine}</p>
      ${input.tipUrl ? `<p style="margin:0 0 12px;"><a href="${input.tipUrl}">Add a tip?</a></p>` : ''}
      ${input.policyLine ? `<p style="margin:0 0 12px;color:#5c6370;">${input.policyLine}</p>` : ''}
      <p style="margin:0;color:#5c6370;font-size:13px;">${receiptContactLine(input)}</p>
      <p style="margin:24px 0 0;text-align:center;"><img src="https://servaiapay.com/logo-icon-32.png" alt="Powered by Servaia" width="16" height="16" style="vertical-align:middle;" /> <span style="color:#8a8a8a;font-size:12px;">Powered by Servaia</span></p>
    </div>
  </body></html>`
}

export function ownerFailedEmail(customerName: string, amount: string, reason: string, willRetry = false): { subject: string; html: string } {
  return {
    subject: `Payment failed: ${customerName}, $${amount}`,
    html: ownerEmailHtml(`<p>The $${amount} payment for ${customerName} did not go through.</p><p>The card company said: ${reason}.</p><p>${willRetry ? 'Servaia will try the card again. You can also ask the customer to save a new card.' : 'Ask the customer to save a new card, or mark the job paid if they paid another way.'}</p><p>This email did not change the payment status.</p>`),
  }
}

export function ownerDisputeEmail(customerName: string, amount: string): { subject: string; html: string } {
  return {
    subject: `Dispute opened: ${customerName}, $${amount}`,
    html: ownerEmailHtml(`<p>${customerName} disputed a $${amount} payment with their card company.</p><p>Open the job in Servaia and gather the receipt, the work notes, and any photos. Reply to the dispute from your Stripe account before the deadline Stripe shows.</p>`),
  }
}

export function ownerDailySummary(businessName: string, lines: string[], total: string): { subject: string; html: string } {
  return {
    subject: `${businessName}: payments yesterday — $${total}`,
    html: ownerEmailHtml(`<p>Here are yesterday's payments for ${businessName}.</p><ul>${lines.map((line) => `<li>${line}</li>`).join('')}</ul><p>Total received: $${total}</p>`),
  }
}

export function ownerEachPayment(businessName: string, customerName: string, amount: string): { subject: string; html: string } {
  return {
    subject: `${businessName} received $${amount} from ${customerName}`,
    html: ownerEmailHtml(`<p>${customerName} paid $${amount}.</p>`),
  }
}
