export {
  nextStatusAfterReceipt,
  remainingBalance,
  validateOfflineReceipt,
} from '@/lib/offline-payments'

export function toMoneySafe(value: number | string | null | undefined): number {
  const parsed = typeof value === 'string' ? parseFloat(value) : Number(value)
  if (!Number.isFinite(parsed)) return 0
  return Math.round(parsed * 100) / 100
}
