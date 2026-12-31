import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireBusinessMember } from '@/lib/auth'

export async function POST(request: Request) {
  const auth = await requireBusinessMember({ roles: ['owner', 'manager'] })
  if (!auth.ok) return auth.response
  const body = await request.json()
  const name = String(body.name || '').trim()
  const price = Number(body.price)
  if (!name || !(price >= 0)) {
    return NextResponse.json({ error: 'Name and price are required' }, { status: 400 })
  }
  const admin = createAdminClient()
  const { data, error } = await admin.from('services').insert({
    business_id: auth.membership.businessId,
    name,
    emoji: '',
    unit: String(body.unit || 'job').trim() || 'job',
    default_price: price,
    active: true,
    sort_order: Number(body.sort_order || 0),
  }).select().single()
  if (error) return NextResponse.json({ error: 'Could not add that service' }, { status: 500 })
  return NextResponse.json({ service: data })
}

export async function PATCH(request: Request) {
  const auth = await requireBusinessMember({ roles: ['owner', 'manager'] })
  if (!auth.ok) return auth.response
  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'Service is required' }, { status: 400 })
  const admin = createAdminClient()
  const updates: Record<string, unknown> = {}
  if (body.name != null) updates.name = String(body.name).trim()
  if (body.price != null) updates.default_price = Number(body.price)
  if (body.unit != null) updates.unit = String(body.unit).trim() || 'job'
  if (body.active != null) updates.active = Boolean(body.active)
  const { error } = await admin.from('services').update(updates).eq('id', body.id).eq('business_id', auth.membership.businessId)
  if (error) return NextResponse.json({ error: 'Could not save that service' }, { status: 500 })
  return NextResponse.json({ success: true })
}

export async function DELETE(request: Request) {
  const auth = await requireBusinessMember({ roles: ['owner', 'manager'] })
  if (!auth.ok) return auth.response
  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'Service is required' }, { status: 400 })
  const admin = createAdminClient()
  const { error } = await admin.from('services').update({ active: false }).eq('id', body.id).eq('business_id', auth.membership.businessId)
  if (error) return NextResponse.json({ error: 'Could not remove that service' }, { status: 500 })
  return NextResponse.json({ success: true })
}
