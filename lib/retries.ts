/** Failed-payment retry offsets, in days after the original failure. */
export const RETRY_OFFSET_DAYS = [1, 3, 5] as const
export const MAX_RETRY_ATTEMPTS = RETRY_OFFSET_DAYS.length

export function nextRetryAt(failedAt: Date, retriesCompleted: number): Date | null {
  if (retriesCompleted < 0 || retriesCompleted >= MAX_RETRY_ATTEMPTS) return null
  const next = new Date(failedAt.getTime())
  next.setUTCDate(next.getUTCDate() + RETRY_OFFSET_DAYS[retriesCompleted])
  return next
}

export function retryIsDue(nextRetryAtValue: string | Date | null | undefined, now = new Date()): boolean {
  if (!nextRetryAtValue) return false
  const due = nextRetryAtValue instanceof Date ? nextRetryAtValue : new Date(nextRetryAtValue)
  return !Number.isNaN(due.getTime()) && due.getTime() <= now.getTime()
}

export function retriesExhausted(retriesCompleted: number): boolean {
  return retriesCompleted >= MAX_RETRY_ATTEMPTS
}
