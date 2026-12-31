export type PayoutCompany = {
  stripe_account_id?: string | null
  stripe_connect_status?: string | null
  charges_enabled?: boolean | null
}

export type PayoutGate =
  | { ok: true; code: null }
  | { ok: false; code: 'PAYOUTS_NOT_CONNECTED' | 'PAYOUTS_PENDING'; message: string }

export function payoutChargeGate(company: PayoutCompany | null | undefined): PayoutGate {
  const accountId = String(company?.stripe_account_id || '').trim()
  const status = String(company?.stripe_connect_status || '').toLowerCase()
  const canCharge = Boolean(accountId) && (status === 'active' || company?.charges_enabled === true)
  if (canCharge) return { ok: true, code: null }
  if (accountId) {
    return {
      ok: false,
      code: 'PAYOUTS_PENDING',
      message: "Stripe is still verifying your account. You can charge as soon as it's done.",
    }
  }
  return {
    ok: false,
    code: 'PAYOUTS_NOT_CONNECTED',
    message: 'Connect your bank to get paid',
  }
}

export function payoutErrorBody(gate: Extract<PayoutGate, { ok: false }>) {
  return { error: gate.message, code: gate.code }
}

export function safeConnectReturnPath(value: unknown): string | null {
  const path = String(value || '').trim()
  if (!path.startsWith('/dashboard') && !path.startsWith('/crew')) return null
  if (path.includes('://') || path.includes('\\')) return null
  return path
}

export class PayoutsNotReadyError extends Error {
  code: 'PAYOUTS_NOT_CONNECTED' | 'PAYOUTS_PENDING'
  constructor(gate: Extract<PayoutGate, { ok: false }>) {
    super(gate.message)
    this.code = gate.code
  }
}
