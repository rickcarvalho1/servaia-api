import { NextResponse } from 'next/server'
import { requireBusinessMember } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/server'

export async function POST(request: Request) {
  const auth = await requireBusinessMember({ roles: ['owner'] })
  if (!auth.ok) return auth.response
  const body = await request.json()
  const batchId = String(body.batchId || '').trim()
  if (!batchId) {
    return NextResponse.json({ error: 'Pick the price change to undo.' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: batch } = await admin
    .from('price_change_batches')
    .select('id, business_id, status')
    .eq('id', batchId)
    .maybeSingle()

  if (!batch || batch.business_id !== auth.membership.businessId) {
    return NextResponse.json({ error: 'That price change was not found.' }, { status: 404 })
  }

  const { data: restored, error } = await admin.rpc('undo_price_raise', {
    p_business_id: auth.membership.businessId,
    p_batch_id: batchId,
  })

  if (error) {
    return NextResponse.json({
      error: 'Could not undo that change. Later price edits were left alone. Try again.',
    }, { status: 500 })
  }

  return NextResponse.json({ success: true, restored })
}
