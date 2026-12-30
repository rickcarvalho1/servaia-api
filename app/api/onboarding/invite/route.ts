import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token')
  if (!token) {
    return NextResponse.json({ error: 'Invite token is required' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('invite_tokens')
    .select('business_id, role, email, phone, expires_at, used')
    .eq('token', token)
    .maybeSingle()

  if (error || !data) {
    return NextResponse.json({ error: 'Invalid invite link' }, { status: 404 })
  }
  if (data.used) {
    return NextResponse.json({ error: 'This invite has already been used' }, { status: 400 })
  }
  if (new Date(data.expires_at) < new Date()) {
    return NextResponse.json({ error: 'This invite has expired' }, { status: 400 })
  }

  return NextResponse.json({
    business_id: data.business_id,
    role: data.role,
    email: data.email,
  })
}
