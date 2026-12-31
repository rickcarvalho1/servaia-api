import { NextResponse } from 'next/server'
import { requireBusinessMember } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/server'
import { resolveTimeZone, todayKey } from '@/lib/timezone'

export async function GET() {
  const auth = await requireBusinessMember()
  if (!auth.ok) return auth.response
  const admin = createAdminClient()
  const { data } = await admin
    .from('service_companies')
    .select('timezone')
    .eq('id', auth.membership.businessId)
    .maybeSingle()
  const timeZone = resolveTimeZone(data?.timezone)
  return NextResponse.json({ timeZone, today: todayKey(timeZone), stored: Boolean(data?.timezone) })
}

export async function POST(request: Request) {
  const auth = await requireBusinessMember({ roles: ['owner', 'manager'] })
  if (!auth.ok) return auth.response
  const body = await request.json()
  const timeZone = resolveTimeZone(body.timeZone)
  const admin = createAdminClient()
  const { data } = await admin
    .from('service_companies')
    .select('timezone')
    .eq('id', auth.membership.businessId)
    .maybeSingle()
  if (data?.timezone && !body.force) {
    return NextResponse.json({ timeZone: resolveTimeZone(data.timezone), saved: false })
  }
  await admin.from('service_companies').update({ timezone: timeZone }).eq('id', auth.membership.businessId)
  return NextResponse.json({ timeZone, saved: true })
}
