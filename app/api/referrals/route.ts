import { NextResponse } from 'next/server'
import { requireBusinessMember } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/server'
import { ensureReferralCode, referralLink } from '@/lib/referrals'

export async function GET() {
  const auth = await requireBusinessMember({ roles: ['owner', 'manager'] })
  if (!auth.ok) return auth.response
  const code = await ensureReferralCode(auth.membership.businessId)
  const admin = createAdminClient()
  const { data } = await admin.from('referrals').select('id, status').eq('referrer_business_id', auth.membership.businessId)
  const visible = (data || []).filter((row: { status?: string }) => row.status !== 'blocked')
  const rewarded = visible.filter((row: { status?: string }) => row.status === 'rewarded').length
  return NextResponse.json({
    code,
    link: referralLink(code),
    referrals: visible.length,
    rewards: rewarded,
  })
}
