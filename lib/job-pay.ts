import crypto from 'crypto'
import { createAdminClient } from '@/lib/supabase/server'

export function newPayToken(): string {
  return crypto.randomBytes(24).toString('hex')
}

export async function createJobPayToken(params: { businessId: string; customerId: string; jobId: string }) {
  const admin = createAdminClient()
  const token = newPayToken()
  const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString()
  const { data: open } = await admin.from('job_pay_tokens').select('token, used_at').eq('job_id', params.jobId)
  for (const row of open || []) {
    if (!row.used_at) {
      await admin.from('job_pay_tokens').update({ used_at: new Date().toISOString() }).eq('token', row.token)
    }
  }
  const { error } = await admin.from('job_pay_tokens').insert({
    token,
    business_id: params.businessId,
    customer_id: params.customerId,
    job_id: params.jobId,
    expires_at: expiresAt,
  })
  if (error) throw new Error('Could not make a card link for this job.')
  return { token, expiresAt }
}

export async function loadJobPayToken(token: string) {
  const admin = createAdminClient()
  const { data } = await admin.from('job_pay_tokens').select('*').eq('token', token).maybeSingle()
  if (!data) return { ok: false as const, error: 'invalid' }
  if (data.used_at) return { ok: false as const, error: 'used' }
  if (new Date(data.expires_at) < new Date()) return { ok: false as const, error: 'expired' }
  return { ok: true as const, row: data }
}
