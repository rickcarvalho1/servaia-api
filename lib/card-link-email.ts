import { createAdminClient } from '@/lib/supabase/server'
import { createPaymentUpdateToken } from '@/lib/after-charge'
import { sendEmail } from '@/lib/notifications'
import { appUrl, getCompanyPlan } from '@/lib/company'
import { customerHasEmail, missingCustomerEmailMessage, shouldAutoEmailCardLink } from '@/lib/customer-contact'
import { localPreviewEnabled } from '@/lib/local-preview'

export function cardLinkEmailSubject(businessName: string) {
  return `Save your card for ${businessName}`
}

export function cardLinkEmailHtml(input: {
  customerName: string
  businessName: string
  cardLink: string
}) {
  return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#f6f6f4;font-family:ui-sans-serif,system-ui,sans-serif;color:#161616;">
  <div style="max-width:520px;margin:0 auto;padding:32px 16px;">
    <div style="background:#ffffff;border-radius:16px;padding:28px;border:1px solid #e4e4df;">
      <p style="margin:0 0 8px;font-size:20px;font-weight:700;">${escapeHtml(input.businessName)}</p>
      <p style="margin:0 0 16px;color:#5c6370;">Hi ${escapeHtml(input.customerName)},</p>
      <p style="margin:0 0 16px;line-height:1.5;">${escapeHtml(input.businessName)} uses Servaia to collect payment after a job is done. Save your card once with the secure link below.</p>
      <p style="margin:0 0 20px;line-height:1.5;">You are not charged when you save the card. You are charged after the work is marked complete.</p>
      <p style="margin:0 0 24px;text-align:center;">
        <a href="${escapeHtml(input.cardLink)}" style="display:inline-block;background:#1f7a4d;color:#ffffff;padding:14px 22px;border-radius:12px;text-decoration:none;font-weight:700;">Save card securely</a>
      </p>
      <p style="margin:0 0 8px;color:#5c6370;font-size:13px;">This link expires in 72 hours.</p>
      <p style="margin:0;color:#5c6370;font-size:13px;">If you did not expect this email, you can ignore it.</p>
      <p style="margin:24px 0 0;text-align:center;color:#8a8a8a;font-size:12px;">Powered by Servaia</p>
    </div>
  </div>
</body>
</html>`
}

function escapeHtml(value: string) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function skipRealSend() {
  return localPreviewEnabled() || process.env.NODE_ENV !== 'production' || process.env.SERVAIA_SKIP_SEND === '1'
}

export async function sendCustomerCardLinkEmail(params: {
  customerId: string
  businessId: string
  resend?: boolean
}) {
  const admin = createAdminClient()
  const { data: customer } = await admin
    .from('customers')
    .select('id, full_name, name, email, phone, payment_method, card_status, card_link_sent_at, business_id')
    .eq('id', params.customerId)
    .eq('business_id', params.businessId)
    .maybeSingle()

  if (!customer) {
    return { ok: false as const, status: 404, error: 'Customer not found' }
  }

  if (customer.card_status === 'active' || customer.card_status === 'authorized') {
    return {
      ok: true as const,
      alreadySaved: true,
      emailSent: false,
      skipped: true,
      email: customer.email || null,
      message: 'This customer already has a card saved.',
    }
  }

  if (!params.resend && customer.card_link_sent_at) {
    return {
      ok: true as const,
      alreadySent: true,
      emailSent: true,
      skipped: true,
      email: customer.email || null,
      sentAt: customer.card_link_sent_at,
      message: customer.email ? `Card link emailed to ${customer.email}` : 'Card link already sent.',
    }
  }

  if (!customerHasEmail(customer)) {
    return {
      ok: false as const,
      status: 400,
      error: missingCustomerEmailMessage('card'),
      needsEmail: true,
    }
  }

  if (!shouldAutoEmailCardLink(customer) && (customer.payment_method || 'card') !== 'card') {
    return {
      ok: false as const,
      status: 400,
      error: 'This customer pays by cash, check, or invoice, so a card link is not needed.',
    }
  }

  const company = await getCompanyPlan(params.businessId)
  const businessName = company?.company_name || company?.name || 'Your service provider'
  const customerName = customer.full_name || customer.name || 'there'
  const token = await createPaymentUpdateToken(customer.id)
  const cardLink = `${appUrl()}/authorize/${token}`
  const sentAt = new Date().toISOString()

  let emailSent = false
  let sendError: string | null = null

  if (skipRealSend()) {
    emailSent = true
  } else {
    const result = await sendEmail({
      to: customer.email,
      subject: cardLinkEmailSubject(businessName),
      html: cardLinkEmailHtml({ customerName, businessName, cardLink }),
    })
    emailSent = result.success
    sendError = result.error || null
  }

  if (emailSent) {
    await admin
      .from('customers')
      .update({
        card_link_sent_at: sentAt,
        card_link_email: customer.email,
      })
      .eq('id', customer.id)
      .eq('business_id', params.businessId)
  }

  if (!emailSent) {
    return {
      ok: false as const,
      status: 502,
      error: sendError || 'Could not email the card link. Try again from the customer page.',
      cardLink,
      email: customer.email,
    }
  }

  return {
    ok: true as const,
    emailSent: true,
    skipped: skipRealSend(),
    email: customer.email,
    cardLink,
    sentAt,
    message: `Card link emailed to ${customer.email}`,
  }
}
