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
}

export function receiptSms(input: ReceiptInput): string {
  if (input.kind === 'refund') {
    return `${input.businessName} refunded $${input.amount} for ${input.services} on ${input.date}.`
  }
  if (input.kind === 'offline') {
    return `${input.businessName} received $${input.amount} by ${input.paidHow || 'cash'} for ${input.services} on ${input.date}. Thank you.`
  }
  const card = input.cardBrand && input.cardLast4 ? ` ${input.cardBrand} ending in ${input.cardLast4}` : ' the card on file'
  return `${input.businessName} charged $${input.amount} to${card} for ${input.services} on ${input.date}. Thank you.`
}

export function receiptEmailSubject(input: ReceiptInput): string {
  if (input.kind === 'refund') return `Refund from ${input.businessName} — $${input.amount}`
  return `Receipt from ${input.businessName} — $${input.amount}`
}

export function receiptEmailHtml(input: ReceiptInput): string {
  const paidLine = input.kind === 'refund'
    ? `This payment was refunded.`
    : input.kind === 'offline'
      ? `Paid by ${input.paidHow || 'cash'}.`
      : `Paid with ${input.cardBrand || 'card'}${input.cardLast4 ? ` ending in ${input.cardLast4}` : ''}.`
  return `<!DOCTYPE html><html><body style="font-family:ui-sans-serif,system-ui,sans-serif;background:#f6f6f4;padding:32px;">
    <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:28px;">
      <p style="margin:0 0 8px;font-size:20px;font-weight:700;">${input.businessName}</p>
      <p style="margin:0 0 20px;color:#5c6370;">Hi ${input.customerName},</p>
      <p style="margin:0 0 8px;"><strong>${input.services}</strong></p>
      <p style="margin:0 0 8px;">Amount: $${input.amount}</p>
      <p style="margin:0 0 8px;">Date: ${input.date}</p>
      <p style="margin:0 0 20px;">${paidLine}</p>
      <p style="margin:0;color:#5c6370;font-size:13px;">Questions? Contact ${input.businessName}.</p>
      <p style="margin:24px 0 0;color:#8a8a8a;font-size:12px;text-align:center;">Powered by Servaia</p>
    </div>
  </body></html>`
}

export function ownerFailedEmail(customerName: string, amount: string, reason: string): { subject: string; html: string } {
  return {
    subject: `Payment failed for ${customerName} — $${amount}`,
    html: `<p>A payment for <strong>${customerName}</strong> did not go through.</p><p>Amount: $${amount}</p><p>Reason: ${reason}</p><p>The payment status was not changed by this email.</p>`,
  }
}

export function ownerDisputeEmail(customerName: string, amount: string): { subject: string; html: string } {
  return {
    subject: `Dispute opened for ${customerName} — $${amount}`,
    html: `<p>A customer disputed a payment of $${amount} for <strong>${customerName}</strong>.</p><p>Open Servaia to review the job.</p>`,
  }
}

export function ownerDailySummary(businessName: string, lines: string[], total: string): { subject: string; html: string } {
  return {
    subject: `${businessName}: payments today — $${total}`,
    html: `<p>Here are today's payments for ${businessName}.</p><ul>${lines.map((line) => `<li>${line}</li>`).join('')}</ul><p>Total received: $${total}</p>`,
  }
}

export function ownerEachPayment(businessName: string, customerName: string, amount: string): { subject: string; html: string } {
  return {
    subject: `${businessName} received $${amount} from ${customerName}`,
    html: `<p>${customerName} paid $${amount}.</p>`,
  }
}
