import crypto from 'crypto'
import { calculateCardCharge, centsToDollars, dollarsToCents } from '@/lib/fees'

export const TIP_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const DEFAULT_TIP_PERCENTS = [15, 20, 25]
export const STANDING_TIP_PERCENTS = [10, 15, 20]
export const MAX_TIP_PERCENT = 100
export const MAX_TIP_CENTS = 50_000

export type CustomTipMode = 'percent' | 'dollar'

export type ResolvedCustomTip =
  | { ok: true; cents: number; percent: number | null; dollars: string }
  | { ok: false; error: string }

export function tipSecret() {
  return process.env.TIP_TOKEN_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'servaia-preview-tip'
}

export function parseTipNumber(value: number | string | null | undefined) {
  if (value == null || value === '') return null
  const amount = typeof value === 'number' ? value : Number(String(value).trim())
  return Number.isFinite(amount) ? amount : null
}

export function resolveCustomTip(
  jobAmountCents: number,
  input: { mode?: CustomTipMode | string | null; value?: number | string | null },
): ResolvedCustomTip {
  const mode = input.mode === 'percent' ? 'percent' : 'dollar'
  const raw = parseTipNumber(input.value)
  if (raw == null) return { ok: false, error: 'Enter a tip amount.' }
  if (raw < 0) return { ok: false, error: 'Tip cannot be negative.' }
  if (raw === 0) return { ok: false, error: 'Enter a tip amount.' }

  if (mode === 'percent') {
    if (raw > MAX_TIP_PERCENT) return { ok: false, error: 'Tip percent cannot be more than 100%.' }
    if (jobAmountCents <= 0) return { ok: false, error: 'This visit has no amount to tip from.' }
    const cents = Math.round(jobAmountCents * (raw / 100))
    if (cents <= 0) return { ok: false, error: 'Enter a tip amount.' }
    if (cents > MAX_TIP_CENTS) return { ok: false, error: 'Tip cannot be more than $500.' }
    return { ok: true, cents, percent: raw, dollars: centsToDollars(cents) }
  }

  const cents = dollarsToCents(raw)
  if (cents <= 0) return { ok: false, error: 'Enter a tip amount.' }
  if (cents > MAX_TIP_CENTS) return { ok: false, error: 'Tip cannot be more than $500.' }
  return { ok: true, cents, percent: null, dollars: centsToDollars(cents) }
}

export function resolveStandingCustomTip(input: { mode?: CustomTipMode | string | null; value?: number | string | null }) {
  const mode = input.mode === 'percent' ? 'percent' : 'dollar'
  const raw = parseTipNumber(input.value)
  if (raw == null) return { ok: false as const, error: 'Enter a tip amount.' }
  if (raw < 0) return { ok: false as const, error: 'Tip cannot be negative.' }
  if (raw === 0) return { ok: false as const, error: 'Enter a tip amount.' }
  if (mode === 'percent') {
    if (raw > MAX_TIP_PERCENT) return { ok: false as const, error: 'Tip percent cannot be more than 100%.' }
    return { ok: true as const, standingTipPercent: raw, standingTipCents: null }
  }
  const cents = dollarsToCents(raw)
  if (cents <= 0) return { ok: false as const, error: 'Enter a tip amount.' }
  if (cents > MAX_TIP_CENTS) return { ok: false as const, error: 'Tip cannot be more than $500.' }
  return { ok: true as const, standingTipPercent: null, standingTipCents: cents }
}

export function tipAmountCents(jobAmountCents: number, input: { percent?: number | null; customDollars?: number | string | null; customPercent?: number | string | null }) {
  if (input.customPercent != null && input.customPercent !== '') {
    const resolved = resolveCustomTip(jobAmountCents, { mode: 'percent', value: input.customPercent })
    return resolved.ok ? resolved.cents : 0
  }
  if (input.customDollars != null && input.customDollars !== '') {
    const resolved = resolveCustomTip(jobAmountCents, { mode: 'dollar', value: input.customDollars })
    return resolved.ok ? resolved.cents : 0
  }
  const percent = Number(input.percent || 0)
  if (!(percent > 0) || jobAmountCents <= 0) return 0
  return Math.min(MAX_TIP_CENTS, Math.round(jobAmountCents * (percent / 100)))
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
