import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireProAccess } from '@/lib/company'

async function loadPlan(id: string, businessId: string) {
  const admin = createAdminClient()
  const { data: plan } = await admin
    .from('recurring_plans')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (!plan) return { error: NextResponse.json({ error: 'Plan not found' }, { status: 404 }) }
  if (plan.business_id !== businessId) {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  }
  return { plan, admin }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requireProAccess({ roles: ['owner', 'manager'], feature: 'Recurring billing' })
  if (!access.ok) return access.response

  const { id } = await context.params
  const loaded = await loadPlan(id, access.membership.businessId)
  if ('error' in loaded) return loaded.error

  const body = await request.json()
  const action = String(body.action || '')
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() }

  if (action === 'pause') updates.status = 'paused'
  else if (action === 'resume') {
    if (loaded.plan.status === 'cancelled' || loaded.plan.status === 'completed') {
      return NextResponse.json({ error: 'Cancelled or completed plans cannot be resumed' }, { status: 400 })
    }
    updates.status = 'active'
  } else if (action === 'cancel') updates.status = 'cancelled'
  else return NextResponse.json({ error: 'action must be pause, resume, or cancel' }, { status: 400 })

  const { data, error } = await loaded.admin
    .from('recurring_plans')
    .update(updates)
    .eq('id', id)
    .eq('business_id', access.membership.businessId)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true, plan: data })
}
