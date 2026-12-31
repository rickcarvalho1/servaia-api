import { toMoney } from '@/lib/pricing'

export const OFFLINE_METHODS = ['cash', 'check', 'zelle', 'venmo', 'other'] as const
export type OfflineMethod = (typeof OFFLINE_METHODS)[number]

export type PaymentLike = {
  amount?: number | string | null
  amount_received?: number | string | null
  amount_refunded?: number | string | null
  payment_status?: string | null
  job_status?: string | null
}

export function jobTotal(payment: PaymentLike): number {
  return toMoney(payment.amount)
}

export function amountReceived(payment: PaymentLike): number {
  if (payment.payment_status === 'charged' || payment.payment_status === 'succeeded') {
    return jobTotal(payment)
  }
  return toMoney(payment.amount_received)
}

export function remainingBalance(payment: PaymentLike): number {
  if (payment.payment_status === 'needs_review' || payment.payment_status === 'manual_collection') {
    return jobTotal(payment)
  }
  if (payment.payment_status === 'charged' || payment.payment_status === 'succeeded' || payment.payment_status === 'refunded') {
    return 0
  }
  return Math.max(0, toMoney(jobTotal(payment) - amountReceived(payment)))
}

export function collectionLabel(payment: PaymentLike): string {
  const status = payment.payment_status || ''
  if (status === 'needs_review' || status === 'manual_collection') return 'Needs review'
  if (status === 'refunded') return 'Refunded'
  if (status === 'failed') return 'Failed'
  if (status === 'charged' || status === 'succeeded') return 'Paid'
  if (status === 'paid') return 'Paid'
  if (status === 'partial') return 'Partial'
  if (status === 'unpaid') return 'Unpaid'
  if (payment.job_status === 'scheduled') return 'Scheduled'
  return status || 'Unpaid'
}

export function isCollectedPayment(payment: PaymentLike): boolean {
  const status = payment.payment_status || ''
  if (status === 'charged' || status === 'succeeded') return true
  if (status === 'paid' || status === 'partial') return amountReceived(payment) > 0
  return false
}

export function collectedAmount(payment: PaymentLike): number {
  if (!isCollectedPayment(payment)) return 0
  if (payment.payment_status === 'charged' || payment.payment_status === 'succeeded') return jobTotal(payment)
  return amountReceived(payment)
}

export function receivedAmount(payment: PaymentLike): number {
  if (payment.payment_status === 'refunded') {
    const received = toMoney(payment.amount_received)
    return received > 0 ? received : jobTotal(payment)
  }
  return collectedAmount(payment)
}

export function refundedAmount(payment: PaymentLike): number {
  const recorded = toMoney(payment.amount_refunded)
  if (recorded > 0) return recorded
  if (payment.payment_status === 'refunded') return receivedAmount(payment)
  return 0
}

export function isUnpaidPayment(payment: PaymentLike): boolean {
  const status = payment.payment_status || ''
  if (status === 'needs_review' || status === 'manual_collection') return true
  if (status === 'unpaid' || status === 'partial' || status === 'failed') return remainingBalance(payment) > 0 || status === 'failed'
  return false
}

export function alreadyPaidAmount(payment: PaymentLike): boolean {
  return collectedAmount(payment) > 0 || payment.payment_status === 'paid' || payment.payment_status === 'charged' || payment.payment_status === 'succeeded'
}

export function cardChargeBlocked(payment: PaymentLike): string | null {
  if (payment.payment_status === 'paid' || payment.payment_status === 'charged' || payment.payment_status === 'succeeded') {
    return 'This job is already marked paid. The card was not charged.'
  }
  if (payment.payment_status === 'partial' && amountReceived(payment) > 0) {
    return 'Part of this job is already marked paid. Charge only the remaining balance, or mark the rest paid.'
  }
  if (payment.payment_status === 'needs_review' || payment.payment_status === 'manual_collection') {
    return 'This job needs review before any card charge. Mark it paid or unpaid first.'
  }
  return null
}

export function nextStatusAfterReceipt(total: number, received: number): 'unpaid' | 'partial' | 'paid' {
  if (received <= 0) return 'unpaid'
  if (received + 0.001 >= total) return 'paid'
  return 'partial'
}

export function validateOfflineReceipt(input: {
  method?: string
  amount?: number
  remaining: number
}): string | null {
  if (!OFFLINE_METHODS.includes(input.method as OfflineMethod)) return 'Choose cash, check, Zelle, Venmo, or other.'
  if (!Number.isFinite(Number(input.amount)) || Number(input.amount) <= 0) return 'Enter the amount received.'
  if (toMoney(input.amount) - input.remaining > 0.001) return 'That is more than the remaining balance.'
  return null
}
