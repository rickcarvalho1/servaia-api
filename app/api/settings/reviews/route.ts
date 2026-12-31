import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireProAccess } from '@/lib/company'

export async function POST(request: Request) {
  const access = await requireProAccess({ roles: ['owner', 'manager'], feature: 'Automatic review requests' })
  if (!access.ok) return access.response

  const body = await request.json()
  const googleReviewUrl = String(body.googleReviewUrl || '').trim()
  const enabled = Boolean(body.enabled)

  if (enabled && !/^https:\/\/.+/i.test(googleReviewUrl)) {
    return NextResponse.json({ error: 'Enter a valid https Google review link' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { error } = await admin
    .from('service_companies')
    .update({
      google_review_url: googleReviewUrl || null,
      review_requests_enabled: enabled,
    })
    .eq('id', access.membership.businessId)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
