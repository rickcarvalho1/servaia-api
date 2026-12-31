import { dollarsToCents } from '@/lib/fees'
import { tipChargeBreakdown } from '@/lib/tips'

export type CancellationSettings = {
  cancellation_fee_enabled?: boolean | null
  cancellation_fee_type?: string | null
  cancellation_fee_amount?: number | string | null
  cancellation_notice_hours?: number | string | null
}

export function cancellationFeeCents(jobAmountCents: number, settings: CancellationSettings) {
  if (!settings.cancellation_fee_enabled) return 0
  const amount = Number(settings.cancellation_fee_amount || 0)
  if (!(amount > 0)) return 0
  if (settings.cancellation_fee_type === 'percent') {
    return Math.round(jobAmountCents * (amount / 100))
  }
  return dollarsToCents(amount)
}

export function cancellationWindowOpen(jobStartsAt: string | null | undefined, now: Date, noticeHours: number) {
  if (!jobStartsAt) return false
  const start = new Date(jobStartsAt).getTime()
  if (Number.isNaN(start)) return false
  const windowMs = Math.max(0, Number(noticeHours) || 0) * 60 * 60 * 1000
  return start - now.getTime() <= windowMs && start >= now.getTime() - windowMs
}

export function cancellationChargeBreakdown(feeCents: number) {
  return tipChargeBreakdown(feeCents)
}

export function cancellationPolicyLine(businessName: string, settings: CancellationSettings) {
  if (!settings.cancellation_fee_enabled) return null
  const hours = Number(settings.cancellation_notice_hours || 24)
  const amount = Number(settings.cancellation_fee_amount || 0)
  const fee = settings.cancellation_fee_type === 'percent' ? `${amount}% of the visit` : `$${amount.toFixed(2)}`
  return `${businessName} may charge a ${fee} cancellation fee if a visit is cancelled within ${hours} hours.`
}

export function cancellationReceiptText(businessName: string, amount: string, service: string, date: string) {
  return `${businessName} charged $${amount} cancellation fee for ${service} on ${date}. Sent via Servaia.`
}
