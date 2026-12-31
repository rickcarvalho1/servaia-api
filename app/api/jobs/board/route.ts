import { NextResponse } from 'next/server'
import { requireBusinessMember } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/server'
import { resolveTimeZone, todayKey, addDaysKey, zonedDayRange } from '@/lib/timezone'
import { generateSeriesVisits } from '@/lib/visit-series-server'

export async function GET(request: Request) {
  const auth = await requireBusinessMember()
  if (!auth.ok) return auth.response
  const url = new URL(request.url)
  const admin = createAdminClient()
  const { data: company } = await admin.from('service_companies').select('timezone').eq('id', auth.membership.businessId).maybeSingle()
  const timeZone = resolveTimeZone(company?.timezone)
  const today = todayKey(timeZone)
  const weekStart = url.searchParams.get('weekStart') || today
  const weekEnd = addDaysKey(weekStart, 6)
  await generateSeriesVisits(auth.membership.businessId)
  const select = 'id, amount, amount_received, payment_status, job_status, completed_at, scheduled_for, assigned_to, paid_method, customers(full_name, name), job_services(name)'
  const startToday = zonedDayRange(today, timeZone).start
  const weekRangeStart = zonedDayRange(weekStart, timeZone).start
  const weekRangeEnd = zonedDayRange(weekEnd, timeZone).end
  const [{ data: needsDate }, { data: overdue }, { data: week }, { data: review }, { data: done }] = await Promise.all([
    admin.from('payments').select(select).eq('business_id', auth.membership.businessId).eq('job_status', 'scheduled').is('scheduled_for', null),
    admin.from('payments').select(select).eq('business_id', auth.membership.businessId).eq('job_status', 'scheduled').lt('scheduled_for', startToday).order('scheduled_for', { ascending: true }),
    admin.from('payments').select(select).eq('business_id', auth.membership.businessId).eq('job_status', 'scheduled').gte('scheduled_for', weekRangeStart).lt('scheduled_for', weekRangeEnd).order('scheduled_for', { ascending: true }),
    admin.from('payments').select(select).eq('business_id', auth.membership.businessId).eq('payment_status', 'needs_review').order('completed_at', { ascending: false }),
    admin.from('payments').select(select).eq('business_id', auth.membership.businessId).eq('job_status', 'completed').neq('payment_status', 'needs_review').order('completed_at', { ascending: false }).limit(100),
  ])
  const overdueRows = (overdue || []).filter((job: any) => !job.scheduled_for || job.scheduled_for < weekRangeStart || job.scheduled_for >= weekRangeEnd)
  return NextResponse.json({
    timeZone,
    today,
    weekStart,
    needsDate: needsDate || [],
    overdue: overdueRows,
    week: week || [],
    review: review || [],
    done: done || [],
  })
}
