import { NextResponse } from 'next/server'
import { requireBusinessMember } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/server'
import { fetchAllRows } from '@/lib/reports'
import { resolveTimeZone } from '@/lib/timezone'
import { buildQuickBooksExport, rangesOverlap } from '@/lib/quickbooks'
import { partnerCards } from '@/lib/partners'

export async function POST(request: Request) {
  const auth = await requireBusinessMember({ roles: ['owner'] })
  if (!auth.ok) return auth.response
  const body = await request.json()
  const start = String(body.start || '')
  const end = String(body.end || '')
  if (!start || !end) {
    return NextResponse.json({ error: 'Pick a start date and an end date.' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: company } = await admin
    .from('service_companies')
    .select('timezone')
    .eq('id', auth.membership.businessId)
    .maybeSingle()
  const timeZone = resolveTimeZone(company?.timezone)

  const { data: prior } = await admin
    .from('quickbooks_exports')
    .select('start_date, end_date, created_at')
    .eq('business_id', auth.membership.businessId)
    .order('created_at', { ascending: false })

  const overlap = (prior || []).some((row: { start_date: string; end_date: string }) => rangesOverlap(start, end, row.start_date, row.end_date))

  const payments = await fetchAllRows(async (from, to) => {
    const { data } = await admin
      .from('payments')
      .select('id, amount, amount_received, amount_refunded, refunded_at, payment_status, completed_at, created_at, cancelled_at, payment_method_type, tip_amount, cancellation_fee_amount, cancellation_fee_status, customers(full_name, name, payment_method), job_services(name, price_charged)')
      .eq('business_id', auth.membership.businessId)
      .range(from, to)
    return data || []
  })
  const customers = await fetchAllRows(async (from, to) => {
    const { data } = await admin
      .from('customers')
      .select('id, full_name, name, email, phone')
      .eq('business_id', auth.membership.businessId)
      .range(from, to)
    return data || []
  })
  const { data: services } = await admin
    .from('services')
    .select('name, default_price')
    .eq('business_id', auth.membership.businessId)

  const exported = buildQuickBooksExport({
    payments: payments as any,
    customers: customers as any,
    services: services || [],
    timeZone,
    start,
    end,
  })

  if (body.record !== false) {
    await admin.from('quickbooks_exports').insert({
      business_id: auth.membership.businessId,
      start_date: start,
      end_date: end,
      created_by: auth.membership.user.id,
    })
  }

  return NextResponse.json({
    ...exported,
    overlap,
    overlapMessage: overlap
      ? 'This date range overlaps an earlier Export for QuickBooks. Importing both can count the same sales twice.'
      : null,
    partners: partnerCards(),
  })
}
