import { NextResponse } from 'next/server'
import type { User } from '@supabase/supabase-js'
import { createAdminClient, createClient } from '@/lib/supabase/server'
import { isAdminEmail } from '@/lib/admin'

export type TeamRole = 'owner' | 'manager' | 'tech'

export type BusinessMembership = {
  user: User
  memberId: string
  businessId: string
  role: TeamRole
  fullName: string | null
  email: string | null
}

type AuthFailure = { ok: false; response: NextResponse }
type AuthSuccess<T> = { ok: true } & T

export async function getSessionUser(): Promise<User | null> {
  const { localPreviewEnabled, currentPreviewUser } = await import('@/lib/local-preview')
  if (localPreviewEnabled()) return (await currentPreviewUser()) as User
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return user ?? null
}

export async function requireUser(): Promise<AuthSuccess<{ user: User }> | AuthFailure> {
  const user = await getSessionUser()
  if (!user) {
    return { ok: false, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  }
  return { ok: true, user }
}

export async function requireAdmin(): Promise<AuthSuccess<{ user: User }> | AuthFailure> {
  const auth = await requireUser()
  if (!auth.ok) return auth
  if (!isAdminEmail(auth.user.email)) {
    return { ok: false, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  }
  return auth
}

export async function getMembershipForUser(userId: string): Promise<BusinessMembership | null> {
  const admin = createAdminClient()
  const { data: member } = await admin
    .from('team_members')
    .select('id, business_id, role, full_name, email, user_id, active')
    .eq('user_id', userId)
    .eq('active', true)
    .maybeSingle()

  if (!member?.business_id) return null

  return {
    user: { id: userId } as User,
    memberId: member.id,
    businessId: member.business_id,
    role: (member.role || 'tech') as TeamRole,
    fullName: member.full_name ?? null,
    email: member.email ?? null,
  }
}

export async function requireBusinessMember(options?: {
  roles?: TeamRole[]
}): Promise<AuthSuccess<{ membership: BusinessMembership }> | AuthFailure> {
  const auth = await requireUser()
  if (!auth.ok) return auth

  const membership = await getMembershipForUser(auth.user.id)
  if (!membership) {
    return { ok: false, response: NextResponse.json({ error: 'Business not found' }, { status: 403 }) }
  }

  membership.user = auth.user

  if (options?.roles && !options.roles.includes(membership.role)) {
    return { ok: false, response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  }

  return { ok: true, membership }
}

export function assertSameBusiness(
  membership: BusinessMembership,
  businessId: string | null | undefined,
): AuthFailure | { ok: true } {
  if (!businessId || businessId !== membership.businessId) {
    return { ok: false, response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  }
  return { ok: true }
}

export async function requireCustomerAccess(customerId: string) {
  const auth = await requireBusinessMember()
  if (!auth.ok) return auth

  const admin = createAdminClient()
  const { data: customer } = await admin
    .from('customers')
    .select('id, business_id, card_status, payment_method, email, phone, full_name, name')
    .eq('id', customerId)
    .maybeSingle()

  if (!customer) {
    return { ok: false as const, response: NextResponse.json({ error: 'Customer not found' }, { status: 404 }) }
  }

  const same = assertSameBusiness(auth.membership, customer.business_id)
  if (!same.ok) return same

  return { ok: true as const, membership: auth.membership, customer }
}

export async function requireJobAccess(jobId: string) {
  const auth = await requireBusinessMember()
  if (!auth.ok) return auth

  const admin = createAdminClient()
  const { data: job } = await admin
    .from('payments')
    .select('id, business_id, customer_id, payment_status, job_status, stripe_charge_id, quote_id, source, source_id, assigned_to, crew_member, amount, amount_received, completion_claimed_at')
    .eq('id', jobId)
    .maybeSingle()

  if (!job) {
    return { ok: false as const, response: NextResponse.json({ error: 'Job not found' }, { status: 404 }) }
  }

  const same = assertSameBusiness(auth.membership, job.business_id)
  if (!same.ok) return same

  return { ok: true as const, membership: auth.membership, job }
}
