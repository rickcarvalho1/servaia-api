import { createAdminClient } from '@/lib/supabase/server'
import { getCompanyPlan } from '@/lib/company'
import { sendEmail } from '@/lib/notifications'
import { recordOwnerActivity } from '@/lib/receipts'
import { payoutChargeGate, stripeRefreshErrorFields, type PayoutCompany } from '@/lib/payouts'
import { getStripe } from '@/lib/payments'

function skipSend() {
  return process.env.NODE_ENV !== 'production' || process.env.SERVAIA_SKIP_SEND === '1' || process.env.LOCAL_FAKE_DATA === '1'
}

export async function refreshPayoutGate(company: (PayoutCompany & { id?: string | null }) | null | undefined) {
  company = company || {}
  const current = payoutChargeGate(company)
  if (current.ok || !company.stripe_account_id) return current
  const { localPreviewEnabled } = await import('@/lib/local-preview')
  if (localPreviewEnabled()) return current
  try {
    const account = await getStripe().accounts.retrieve(company.stripe_account_id)
    if (account.charges_enabled) {
      if (company.id) {
        const admin = createAdminClient()
        await admin.from('service_companies').update({ stripe_connect_status: 'active' }).eq('id', company.id)
      }
      return payoutChargeGate({ ...company, charges_enabled: true, stripe_connect_status: 'active' })
    }
  } catch (err) {
    const stripeError = stripeRefreshErrorFields(err)
    console.error('Unable to refresh Stripe charge status', {
      accountId: company.stripe_account_id,
      message: stripeError.message,
      code: stripeError.code,
      type: stripeError.type,
    })
    throw err
  }
  return current
}

export async function notifyOwnerPayoutsNeeded(businessId: string, detail: string) {
  const admin = createAdminClient()
  const company = await getCompanyPlan(businessId)
  const { resolveTimeZone, todayKey } = await import('@/lib/timezone')
  const dayKey = todayKey(resolveTimeZone(company?.timezone))
  const { data: existing } = await admin
    .from('owner_notice_log')
    .select('id')
    .eq('business_id', businessId)
    .eq('kind', 'payouts_needed')
    .eq('notice_key', dayKey)
    .maybeSingle()
  if (existing) return { sent: false }
  await admin.from('owner_notice_log').insert({ business_id: businessId, kind: 'payouts_needed', notice_key: dayKey })
  await recordOwnerActivity({
    businessId,
    kind: 'payouts_needed',
    label: detail,
  })
  if (company?.owner_email && !skipSend()) {
    await sendEmail({
      to: company.owner_email,
      subject: 'Connect payouts to get paid',
      html: (await import('@/lib/owner-email')).ownerEmailHtml(`<p>${detail}</p><p>Connect your bank to get paid. Stripe handles this securely. Takes a few minutes.</p>`),
    })
  }
  return { sent: true }
}
