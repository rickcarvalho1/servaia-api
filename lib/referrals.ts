import crypto from 'crypto'
import { createAdminClient } from '@/lib/supabase/server'
import { sendEmail } from '@/lib/notifications'
import { PRO_PRICE_CENTS } from '@/lib/pro'

export const REFERRAL_MIN_DOLLARS = 20
export const REFERRAL_YEAR_CAP = 12
export const REFERRAL_TRIAL_DAYS = 30

export type ReferralCompany = {
  id?: string | null
  owner_email?: string | null
  owner_phone?: string | null
  owner_id?: string | null
  stripe_account_id?: string | null
  payout_bank_last4?: string | null
  plan?: string | null
  subscription_status?: string | null
  stripe_subscription_id?: string | null
  stripe_customer_id?: string | null
  pro_current_period_end?: string | null
  referral_trial?: boolean | null
}

export type ReferralRow = {
  id: string
  referrer_business_id: string
  referred_business_id: string
  status: string
  reward_applied_at?: string | null
}

export function newReferralCode() {
  return crypto.randomBytes(4).toString('hex').toUpperCase()
}

export function referralLink(code: string) {
  return `https://servaiapay.com/r/${code}`
}

export function isSelfReferral(referrer: ReferralCompany, referred: ReferralCompany) {
  if (referrer.id && referred.id && referrer.id === referred.id) return true
  if (referrer.owner_id && referred.owner_id && referrer.owner_id === referred.owner_id) return true
  const emailA = String(referrer.owner_email || '').trim().toLowerCase()
  const emailB = String(referred.owner_email || '').trim().toLowerCase()
  if (emailA && emailA === emailB) return true
  const phoneA = String(referrer.owner_phone || '').replace(/\D/g, '')
  const phoneB = String(referred.owner_phone || '').replace(/\D/g, '')
  if (phoneA && phoneA === phoneB) return true
  if (referrer.stripe_account_id && referrer.stripe_account_id === referred.stripe_account_id) return true
  if (referrer.payout_bank_last4 && referred.payout_bank_last4 && referrer.payout_bank_last4 === referred.payout_bank_last4) return true
  return false
}

export function qualifiesForReferralReward(input: {
  amountDollars: number
  paymentStatus?: string | null
  paymentMethodType?: string | null
  paidMethod?: string | null
  refunded?: boolean
  disputed?: boolean
  livemode?: boolean
  priorSuccessfulCardCharges?: number
}) {
  if (input.livemode === false) return false
  if (input.refunded || input.disputed) return false
  if ((input.priorSuccessfulCardCharges || 0) > 0) return false
  const method = String(input.paymentMethodType || input.paidMethod || 'card').toLowerCase()
  if (method && !['card', 'credit', 'debit'].includes(method) && method !== '') return false
  if (!['charged', 'succeeded', 'paid'].includes(String(input.paymentStatus || 'charged'))) return false
  return input.amountDollars >= REFERRAL_MIN_DOLLARS
}

export function stackedTrialEnd(currentEnd: string | null | undefined, now = new Date()) {
  const base = currentEnd && new Date(currentEnd).getTime() > now.getTime() ? new Date(currentEnd) : now
  return new Date(base.getTime() + REFERRAL_TRIAL_DAYS * 24 * 60 * 60 * 1000).toISOString()
}

export function trialShouldRevert(company: ReferralCompany, now = new Date()) {
  if (!company.referral_trial || company.stripe_subscription_id) return false
  if (!company.pro_current_period_end) return false
  return new Date(company.pro_current_period_end).getTime() <= now.getTime()
}

export function referralGrantKind(company: ReferralCompany): 'credit' | 'trial' {
  if (company.plan === 'pro' && company.stripe_subscription_id && !company.referral_trial) return 'credit'
  return 'trial'
}

export function trialGrantUpdate(company: ReferralCompany, now = new Date()) {
  return {
    plan: 'pro' as const,
    subscription_status: company.stripe_subscription_id ? company.subscription_status || 'active' : 'trialing',
    referral_trial: !company.stripe_subscription_id,
    pro_current_period_end: stackedTrialEnd(company.pro_current_period_end, now),
  }
}

export function trialRevertUpdate() {
  return {
    plan: 'free' as const,
    subscription_status: 'active',
    referral_trial: false,
  }
}

export function claimReferralReward(status: string | null | undefined) {
  if (status !== 'pending') return { claimed: false as const, nextStatus: status || 'pending' }
  return { claimed: true as const, nextStatus: 'rewarded' }
}

export function yearCapReached(earnedCount: number) {
  return earnedCount >= REFERRAL_YEAR_CAP
}

export function proMonthCreditCents() {
  return -PRO_PRICE_CENTS
}

export async function applyPaidProReferralMonth(
  stripe: {
    customers: { createBalanceTransaction: (...args: never[]) => Promise<unknown> }
    subscriptions: { update: (...args: never[]) => Promise<unknown> }
  },
  company: ReferralCompany,
  idempotencyKey: string,
) {
  if (process.env.STRIPE_REFERRAL_COUPON_ID && company.stripe_subscription_id) {
    await (stripe.subscriptions.update as (id: string, params: { discounts: Array<{ coupon: string }> }, opts?: { idempotencyKey?: string }) => Promise<unknown>)(
      company.stripe_subscription_id,
      { discounts: [{ coupon: process.env.STRIPE_REFERRAL_COUPON_ID }] },
      { idempotencyKey },
    )
    return { applied: 'coupon' as const }
  }
  if (!company.stripe_customer_id) return { applied: 'none' as const }
  await (stripe.customers.createBalanceTransaction as (id: string, params: { amount: number; currency: string; description: string }, opts?: { idempotencyKey?: string }) => Promise<unknown>)(
    company.stripe_customer_id,
    {
      amount: proMonthCreditCents(),
      currency: 'usd',
      description: 'Referral free month of Pro',
    },
    { idempotencyKey },
  )
  return { applied: 'credit' as const }
}

function skipSend() {
  return process.env.NODE_ENV !== 'production' || process.env.SERVAIA_SKIP_SEND === '1' || process.env.LOCAL_FAKE_DATA === '1'
}

function liveMode() {
  if (process.env.LOCAL_FAKE_DATA === '1') return true
  if (!process.env.STRIPE_SECRET_KEY) return true
  return !String(process.env.STRIPE_SECRET_KEY).startsWith('sk_test')
}

const COMPANY_REFERRAL_SELECT =
  'id, owner_email, owner_phone, owner_id, stripe_account_id, payout_bank_last4, plan, subscription_status, stripe_subscription_id, stripe_customer_id, pro_current_period_end, referral_trial, name, company_name, referral_code'

export async function ensureReferralCode(businessId: string) {
  const admin = createAdminClient()
  const { data } = await admin.from('service_companies').select('id, referral_code').eq('id', businessId).maybeSingle()
  if (data?.referral_code) return data.referral_code as string
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = newReferralCode()
    const { error } = await admin.from('service_companies').update({ referral_code: code }).eq('id', businessId)
    if (!error) {
      const { data: saved } = await admin.from('service_companies').select('referral_code').eq('id', businessId).maybeSingle()
      if (saved?.referral_code) return saved.referral_code as string
    }
  }
  const { data: again } = await admin.from('service_companies').select('referral_code').eq('id', businessId).maybeSingle()
  return (again?.referral_code as string) || newReferralCode()
}

export async function attachReferral(referredBusinessId: string, code: string | null | undefined) {
  const normalized = String(code || '').trim().toUpperCase()
  if (!normalized) return { ok: false as const, reason: 'missing' }
  const admin = createAdminClient()
  const { data: referrer } = await admin.from('service_companies').select(COMPANY_REFERRAL_SELECT).eq('referral_code', normalized).maybeSingle()
  const { data: referred } = await admin.from('service_companies').select(COMPANY_REFERRAL_SELECT).eq('id', referredBusinessId).maybeSingle()
  if (!referrer || !referred) return { ok: false as const, reason: 'unknown' }
  if (isSelfReferral(referrer, referred)) {
    await admin.from('referrals').insert({
      referrer_business_id: referrer.id,
      referred_business_id: referred.id,
      code: normalized,
      status: 'blocked',
    })
    return { ok: false as const, reason: 'self' }
  }
  await admin.from('service_companies').update({ referred_by_code: normalized }).eq('id', referred.id)
  const { error } = await admin.from('referrals').insert({
    referrer_business_id: referrer.id,
    referred_business_id: referred.id,
    code: normalized,
    status: 'pending',
  })
  if (error) return { ok: false as const, reason: 'duplicate' }
  return { ok: true as const }
}

async function grantProMonth(businessId: string, referralId: string) {
  const admin = createAdminClient()
  const { data: company } = await admin
    .from('service_companies')
    .select(COMPANY_REFERRAL_SELECT)
    .eq('id', businessId)
    .maybeSingle()
  if (!company) return
  const { localPreviewEnabled } = await import('@/lib/local-preview')
  if (referralGrantKind(company) === 'credit' && !localPreviewEnabled()) {
    const { getStripe } = await import('@/lib/payments')
    await applyPaidProReferralMonth(getStripe(), company, `referral:${referralId}:${businessId}`)
    return
  }
  await admin.from('service_companies').update(trialGrantUpdate(company)).eq('id', businessId)
}

export async function revertExpiredReferralTrials(now = new Date()) {
  const admin = createAdminClient()
  const { data } = await admin
    .from('service_companies')
    .select('id, referral_trial, plan, subscription_status, pro_current_period_end, stripe_subscription_id')
    .eq('referral_trial', true)
  let reverted = 0
  for (const company of data || []) {
    if (!trialShouldRevert(company, now)) continue
    await admin.from('service_companies').update(trialRevertUpdate()).eq('id', company.id)
    reverted += 1
  }
  return { reverted }
}

async function chargeLooksSafe(payment: { stripe_charge_id?: string | null; amount_refunded?: number | string | null; payment_status?: string | null }) {
  if (Number(payment.amount_refunded || 0) > 0) return { refunded: true, disputed: false, livemode: liveMode() }
  if (['refunded', 'disputed'].includes(String(payment.payment_status || ''))) {
    return { refunded: payment.payment_status === 'refunded', disputed: payment.payment_status === 'disputed', livemode: liveMode() }
  }
  const { localPreviewEnabled } = await import('@/lib/local-preview')
  if (localPreviewEnabled() || !payment.stripe_charge_id || !process.env.STRIPE_SECRET_KEY) {
    return { refunded: false, disputed: false, livemode: liveMode() }
  }
  try {
    const { getStripe } = await import('@/lib/payments')
    const charge = await getStripe().charges.retrieve(payment.stripe_charge_id)
    return {
      refunded: Boolean(charge.refunded) || Number(charge.amount_refunded || 0) > 0,
      disputed: Boolean(charge.disputed),
      livemode: Boolean(charge.livemode),
    }
  } catch {
    return { refunded: false, disputed: false, livemode: liveMode() }
  }
}

export async function maybeRewardReferral(businessId: string, paymentId: string, amountDollars: number) {
  const admin = createAdminClient()
  const { data: payment } = await admin
    .from('payments')
    .select('id, payment_status, payment_method_type, paid_method, amount_refunded, stripe_charge_id')
    .eq('id', paymentId)
    .maybeSingle()
  const { data: prior } = await admin
    .from('payments')
    .select('id, payment_status, payment_method_type, paid_method')
    .eq('business_id', businessId)
    .neq('id', paymentId)
  const priorSuccessfulCardCharges = (prior || []).filter((row: { payment_status?: string | null; payment_method_type?: string | null; paid_method?: string | null }) => {
    if (!['charged', 'succeeded', 'paid'].includes(String(row.payment_status || ''))) return false
    const method = String(row.payment_method_type || row.paid_method || 'card').toLowerCase()
    return ['card', 'credit', 'debit', ''].includes(method)
  }).length

  const safety = await chargeLooksSafe(payment || {})
  if (!qualifiesForReferralReward({
    amountDollars,
    paymentStatus: payment?.payment_status,
    paymentMethodType: payment?.payment_method_type,
    paidMethod: payment?.paid_method,
    refunded: safety.refunded,
    disputed: safety.disputed,
    livemode: safety.livemode,
    priorSuccessfulCardCharges,
  })) return { rewarded: false }

  const { data: referral } = await admin.from('referrals').select('*').eq('referred_business_id', businessId).maybeSingle()
  if (!referral || referral.status !== 'pending') return { rewarded: false }

  const { data: referrer } = await admin.from('service_companies').select(COMPANY_REFERRAL_SELECT).eq('id', referral.referrer_business_id).maybeSingle()
  const { data: referred } = await admin.from('service_companies').select(COMPANY_REFERRAL_SELECT).eq('id', referral.referred_business_id).maybeSingle()
  if (referrer && referred && isSelfReferral(referrer, referred)) {
    await admin.from('referrals').update({ status: 'blocked' }).eq('id', referral.id).eq('status', 'pending')
    return { rewarded: false }
  }

  const yearAgo = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString()
  const { data: earned } = await admin
    .from('referrals')
    .select('id')
    .eq('referrer_business_id', referral.referrer_business_id)
    .eq('status', 'rewarded')
    .gte('reward_applied_at', yearAgo)
  const capHit = yearCapReached((earned || []).length)

  const claim = claimReferralReward(referral.status)
  if (!claim.claimed) return { rewarded: false }

  const { data: claimed } = await admin
    .from('referrals')
    .update({ status: 'rewarded', reward_applied_at: new Date().toISOString(), qualifying_payment_id: paymentId })
    .eq('id', referral.id)
    .eq('status', 'pending')
    .select('id')
  if (!claimed?.length) return { rewarded: false }

  if (!capHit) await grantProMonth(referral.referrer_business_id, referral.id)
  await grantProMonth(referral.referred_business_id, referral.id)

  const referredName = referred?.company_name || referred?.name || 'A business'
  if (!skipSend() && !capHit && referrer?.owner_email) {
    await sendEmail({
      to: referrer.owner_email,
      subject: 'You earned a free month of Pro',
      html: `${(await import('@/lib/owner-email')).ownerEmailHtml(`<p>You earned a free month of Pro — ${referredName} just got paid with Servaia.</p><p>Rick Carvalho, Founder</p>`)}`,
    })
  }
  if (!skipSend() && referred?.owner_email) {
    await sendEmail({
      to: referred.owner_email,
      subject: 'Your free month of Pro is on',
      html: `${(await import('@/lib/owner-email')).ownerEmailHtml(`<p>Your free month of Pro is on.</p><p>Rick Carvalho, Founder</p>`)}`,
    })
  }
  return { rewarded: true, referrerCapped: capHit }
}
