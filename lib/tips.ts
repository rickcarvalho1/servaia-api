import crypto from 'crypto'
import { calculateCardCharge, dollarsToCents } from '@/lib/fees'

export const TIP_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const DEFAULT_TIP_PERCENTS = [15, 20, 25]
export const STANDING_TIP_PERCENTS = [10, 15, 20]

export function tipSecret() {
  return process.env.TIP_TOKEN_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'servaia-preview-tip'
}

export function tipAmountCents(jobAmountCents: number, input: { percent?: number | null; customDollars?: number | string | null }) {
  if (input.customDollars != null && input.customDollars !== '') {
    return Math.max(0, dollarsToCents(input.customDollars))
  }
  const percent = Number(input.percent || 0)
  if (!(percent > 0) || jobAmountCents <= 0) return 0
  return Math.round(jobAmountCents * (percent / 100))
}

export function tipChargeBreakdown(tipCents: number) {
  return calculateCardCharge({ jobAmountCents: tipCents, surchargeEnabled: false })
}

export function signTipToken(paymentId: string, expiresAtMs: number, secret = tipSecret()) {
  const payload = `${paymentId}.${expiresAtMs}`
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex')
  return `${payload}.${sig}`
}

export function readTipToken(token: string, now = Date.now(), secret = tipSecret()) {
  const parts = String(token || '').split('.')
  if (parts.length !== 3) return { ok: false as const, error: 'invalid' as const }
  const [paymentId, expiresRaw, sig] = parts
  const expiresAtMs = Number(expiresRaw)
  if (!paymentId || !Number.isFinite(expiresAtMs)) return { ok: false as const, error: 'invalid' as const }
  const expected = crypto.createHmac('sha256', secret).update(`${paymentId}.${expiresAtMs}`).digest('hex')
  const left = Buffer.from(sig)
  const right = Buffer.from(expected)
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) {
    return { ok: false as const, error: 'invalid' as const }
  }
  if (expiresAtMs <= now) return { ok: false as const, error: 'expired' as const }
  return { ok: true as const, paymentId, expiresAtMs }
}

export function tipCrewName(job: { crew_member?: string | null; assigned_to?: string | null }) {
  return String(job.crew_member || job.assigned_to || '').trim() || null
}

export function standingTipCents(jobAmountCents: number, customer: { standing_tip_percent?: number | string | null; standing_tip_cents?: number | null }) {
  if (customer.standing_tip_cents && customer.standing_tip_cents > 0) return customer.standing_tip_cents
  return tipAmountCents(jobAmountCents, { percent: Number(customer.standing_tip_percent || 0) })
}
