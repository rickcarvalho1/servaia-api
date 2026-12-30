import { NextResponse } from 'next/server'
import { requireBusinessMember } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/server'
import { fetchAllRows, buildReports } from '@/lib/reports'
import { periodRange, resolveTimeZone, type ReportPeriod } from '@/lib/timezone'
import { partnerCards } from '@/lib/partners'

export async function GET(request: Request) {
  const auth = await requireBusinessMember({ roles: ['owner', 'manager'] })
  if (!auth.ok) return auth.response

  const url = new URL(request.url)
  const period = (url.searchParams.get('period') || 'month') as ReportPeriod
  const customStart = url.searchParams.get('start') || undefined
  const customEnd = url.searchParams.get('end') || undefined
  const anchor = url.searchParams.get('anchor') || undefined

  const admin = createAdminClient()
  const { data: company } = await admin
    .from('service_companies')
    .select('id, timezone')
    .eq('id', auth.membership.businessId)
    .maybeSingle()

  const timeZone = resolveTimeZone(company?.timezone)
  const range = periodRange(period, timeZone, customStart, customEnd, new Date(), anchor)

  const payments = await fetchAllRows(async (from, to) => {
    const { data } = await admin
      .from('payments')
      .select('id, amount, amount_received, amount_refunded, refunded_at, payment_status, job_status, completed_at, created_at, assigned_to, crew_member, payment_method_type, paid_method, customer_id, tip_amount, tip_crew_member, cancellation_fee_amount, cancellation_fee_status, cancelled_at, customers(id, full_name, name, payment_method, card_status), job_services(name, price_charged)')
      .eq('business_id', auth.membership.businessId)
      .order('created_at', { ascending: false })
      .range(from, to)
    return data || []
  })

  const customers = await fetchAllRows(async (from, to) => {
    const { data } = await admin
      .from('customers')
      .select('id, full_name, name, card_status, payment_method, created_at, email, phone')
      .eq('business_id', auth.membership.businessId)
      .range(from, to)
    return data || []
  })

  const invoices = await fetchAllRows(async (from, to) => {
    const { data } = await admin
      .from('invoices')
      .select('id, status, total_cents, customer_id, created_at')
      .eq('business_id', auth.membership.businessId)
      .range(from, to)
    return data || []
  })

  const report = buildReports({
    payments: payments as any,
    customers: customers as any,
    invoices: invoices as any,
    timeZone,
    start: range.start,
    end: range.end,
    previousStart: range.previousStart,
    previousEnd: range.previousEnd,
  })

  return NextResponse.json({
    ...report,
    timeZone,
    range,
    partners: partnerCards(),
  })
}
