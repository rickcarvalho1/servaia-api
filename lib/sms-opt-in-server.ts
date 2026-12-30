import { createAdminClient } from '@/lib/supabase/server'
import { sendSMS } from '@/lib/notifications'
import { smsIsEnabled } from '@/lib/visit-messages'
import { SMS_OPT_IN_TEXT_VERSION, smsConfirmationText, toE164 } from '@/lib/sms-consent'

export async function recordSmsOptIn(params: {
  customerId: string
  source: 'authorize' | 'pay' | 'quote'
  smsOptIn: boolean
  phone?: string | null
  businessName: string
}) {
  if (!params.smsOptIn) return { optedIn: false }

  const admin = createAdminClient()
  const { data: customer } = await admin
    .from('customers')
    .select('id, phone, sms_opt_in, sms_confirmation_sent_at')
    .eq('id', params.customerId)
    .maybeSingle()
  if (!customer) return { optedIn: false }

  const phone = toE164(params.phone) || toE164(customer.phone) || customer.phone || null
  const already = Boolean(customer.sms_opt_in)
  const update: Record<string, unknown> = {
    sms_opt_in: true,
    sms_opted_out_at: null,
  }
  if (!already) {
    update.sms_opt_in_at = new Date().toISOString()
    update.sms_opt_in_source = params.source
    update.sms_opt_in_text_version = SMS_OPT_IN_TEXT_VERSION
  }
  if (phone && phone !== customer.phone) update.phone = phone
  await admin.from('customers').update(update).eq('id', params.customerId)

  if (!already && phone && smsIsEnabled() && !customer.sms_confirmation_sent_at) {
    const sent = await sendSMS({ to: phone, body: smsConfirmationText(params.businessName), skipFooter: true })
    if (sent.success) {
      await admin.from('customers').update({ sms_confirmation_sent_at: new Date().toISOString() }).eq('id', params.customerId)
    }
  }
  return { optedIn: true }
}
