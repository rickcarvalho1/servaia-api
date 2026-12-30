import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { loadJobPayToken } from '@/lib/job-pay'
import { localPreviewEnabled } from '@/lib/local-preview'

export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const loaded = await loadJobPayToken(token)
  const admin = createAdminClient()
  let row = loaded.ok ? loaded.row : null
  if (!row) {
    const { data: used } = await admin.from('job_pay_tokens').select('*').eq('token', token).maybeSingle()
    if (!used || !used.used_at) return NextResponse.json({ error: loaded.ok ? 'invalid' : loaded.error }, { status: 401 })
    row = used
  }
  const { data: job } = await admin
    .from('payments')
    .select('id, amount, payment_status, job_status, completed_at, paid_at, job_services(name, price_charged), customers(full_name, name, phone, card_status, card_brand, card_last4)')
    .eq('id', row.job_id)
    .maybeSingle()
  const { data: company } = await admin
    .from('service_companies')
    .select('name, company_name, timezone, tips_enabled, tip_percents, cancellation_fee_enabled, cancellation_fee_type, cancellation_fee_amount, cancellation_notice_hours')
    .eq('id', row.business_id)
    .maybeSingle()
  const customer = Array.isArray(job?.customers) ? job?.customers[0] : job?.customers
  const services = (job?.job_services || []).map((line: any) => line.name).join(', ')
  const amount = Number(job?.amount || 0) || (job?.job_services || []).reduce((sum: number, line: any) => sum + Number(line.price_charged || 0), 0)
  const paid = ['charged', 'succeeded', 'paid'].includes(String(job?.payment_status || ''))
  const { resolveTimeZone, formatBusinessDate } = await import('@/lib/timezone')
  const { displayCardBrand } = await import('@/lib/receipt-copy')
  const timeZone = resolveTimeZone(company?.timezone)
  return NextResponse.json({
    businessName: company?.company_name || company?.name || 'Your service provider',
    customerName: customer?.full_name || customer?.name || 'Customer',
    hasPhone: Boolean(customer?.phone),
    services,
    amount: amount.toFixed(2),
    cardSaved: customer?.card_status === 'active' || customer?.card_status === 'authorized',
    paid,
    processing: job?.payment_status === 'processing',
    failed: job?.payment_status === 'failed',
    preview: localPreviewEnabled(),
    cardBrand: customer?.card_brand ? displayCardBrand(customer.card_brand) : null,
    cardLast4: customer?.card_last4 || null,
    paidDate: paid ? formatBusinessDate(job?.completed_at || job?.paid_at || new Date().toISOString(), timeZone) : null,
    tipsEnabled: company?.tips_enabled !== false,
    tipPercents: company?.tip_percents || [15, 20, 25],
    policyLine: (await import('@/lib/cancellation')).cancellationPolicyLine(company?.company_name || company?.name || 'This business', company || {}),
  })
}
