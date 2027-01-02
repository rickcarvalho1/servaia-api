import { NextResponse } from 'next/server'
import { requireJobAccess } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/server'
import { sendCustomerReceipt } from '@/lib/receipts'

export async function POST(request: Request) {
  const { jobId } = await request.json()
  const access = await requireJobAccess(jobId)
  if (!access.ok) return access.response
  if (access.membership.role === 'tech') {
    return NextResponse.json({ error: 'Only the owner or a manager can resend a receipt.' }, { status: 403 })
  }
  const admin = createAdminClient()
  const { data: job } = await admin.from('payments').select('id, customer_id, amount, payment_status, paid_method, completed_at').eq('id', jobId).maybeSingle()
  if (!job || !['charged', 'succeeded', 'paid', 'partial', 'refunded'].includes(job.payment_status)) {
    return NextResponse.json({ error: 'A receipt can be sent only after the job is paid.' }, { status: 400 })
  }
  const { data: customer } = await admin.from('customers').select('email, phone, sms_opt_in').eq('id', job.customer_id).maybeSingle()
  const { smsIsEnabled } = await import('@/lib/visit-messages')
  const { missingCustomerEmailMessage } = await import('@/lib/customer-contact')
  const canEmail = Boolean(customer?.email)
  const canSms = smsIsEnabled() && Boolean(customer?.phone && customer?.sms_opt_in)
  if (!canEmail && !canSms) {
    return NextResponse.json({ error: missingCustomerEmailMessage('receipt'), needsEmail: true }, { status: 400 })
  }
  await sendCustomerReceipt({
    businessId: access.membership.businessId,
    customerId: job.customer_id,
    paymentId: job.id,
    kind: job.payment_status === 'refunded' ? 'refund' : ['paid', 'partial'].includes(job.payment_status) ? 'offline' : 'card',
    amount: Number(job.amount || 0).toFixed(2),
    services: 'Service',
    date: job.completed_at ? (await import('@/lib/timezone')).formatBusinessDate(job.completed_at, (await import('@/lib/timezone')).resolveTimeZone((await admin.from('service_companies').select('timezone').eq('id', access.membership.businessId).maybeSingle()).data?.timezone)) : '',
    paidHow: job.paid_method,
    resend: true,
  })
  return NextResponse.json({ success: true })
}
