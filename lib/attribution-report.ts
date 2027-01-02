import { payoutSetupStatus, type AdminCompany, type AdminPayment, type AdminQuoteDeposit } from '@/lib/admin-metrics'

export type AttributionCompany = AdminCompany & {
  signup_utm_source?: string | null
  signup_utm_medium?: string | null
  signup_utm_campaign?: string | null
  signup_utm_content?: string | null
  signup_utm_term?: string | null
  signup_fbclid?: string | null
  signup_gclid?: string | null
  signup_referrer?: string | null
  signup_landing_page?: string | null
  signup_captured_at?: string | null
}

export type AttributionReportRow = {
  id: string
  name: string
  ownerEmail: string | null
  signupAt: string | null
  source: string
  medium: string
  campaign: string
  ad: string
  payoutsConnected: boolean
  firstLiveCardChargeAt: string | null
}

export type AttributionCampaignSummary = {
  source: string
  campaign: string
  ad: string
  signups: number
  payoutsConnected: number
  firstLiveCardCharges: number
}

function isLiveCardCharge(payment: AdminPayment): boolean {
  const status = payment.payment_status || ''
  if (status !== 'charged' && status !== 'succeeded') return false
  if (!payment.stripe_charge_id) return false
  const method = (payment.payment_method_type || 'card').toLowerCase()
  return method !== 'us_bank_account' && method !== 'cash' && method !== 'check'
}

export function firstLiveCardChargeAt(
  businessId: string,
  payments: AdminPayment[],
  deposits: AdminQuoteDeposit[] = [],
): string | null {
  const stamps: string[] = []
  for (const payment of payments) {
    if (payment.business_id !== businessId) continue
    if (!isLiveCardCharge(payment)) continue
    const stamp = payment.completed_at || payment.created_at
    if (stamp) stamps.push(stamp)
  }
  for (const deposit of deposits) {
    if (deposit.business_id !== businessId) continue
    if (deposit.deposit_status !== 'paid') continue
    if (!deposit.deposit_payment_intent_id) continue
    if (deposit.deposit_paid_at) stamps.push(deposit.deposit_paid_at)
  }
  stamps.sort()
  return stamps[0] || null
}

export function attributionSourceLabel(company: AttributionCompany): string {
  if (company.signup_utm_source) return company.signup_utm_source
  if (company.signup_fbclid) return 'meta'
  if (company.signup_gclid) return 'google'
  if (company.signup_referrer) return 'referral'
  return 'direct'
}

export function buildAttributionReportRow(
  company: AttributionCompany,
  payments: AdminPayment[],
  deposits: AdminQuoteDeposit[] = [],
): AttributionReportRow {
  return {
    id: company.id,
    name: (company.company_name || company.name || 'Untitled business').trim() || 'Untitled business',
    ownerEmail: company.owner_email || null,
    signupAt: company.created_at || null,
    source: attributionSourceLabel(company),
    medium: company.signup_utm_medium || (company.signup_fbclid ? 'paid_social' : company.signup_gclid ? 'cpc' : 'none'),
    campaign: company.signup_utm_campaign || 'none',
    ad: company.signup_utm_content || 'none',
    payoutsConnected: payoutSetupStatus(company) === 'ready',
    firstLiveCardChargeAt: firstLiveCardChargeAt(company.id, payments, deposits),
  }
}

export function summarizeAttribution(rows: AttributionReportRow[]): AttributionCampaignSummary[] {
  const groups = new Map<string, AttributionCampaignSummary>()
  for (const row of rows) {
    const key = `${row.source}||${row.campaign}||${row.ad}`
    const current = groups.get(key) || {
      source: row.source,
      campaign: row.campaign,
      ad: row.ad,
      signups: 0,
      payoutsConnected: 0,
      firstLiveCardCharges: 0,
    }
    current.signups += 1
    if (row.payoutsConnected) current.payoutsConnected += 1
    if (row.firstLiveCardChargeAt) current.firstLiveCardCharges += 1
    groups.set(key, current)
  }
  return [...groups.values()].sort((a, b) => b.signups - a.signups || a.source.localeCompare(b.source))
}
