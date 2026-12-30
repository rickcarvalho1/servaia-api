import { createAdminClient } from '@/lib/supabase/server'
import type { BusinessMembership } from '@/lib/auth'
import { crewCanChargeJob } from '@/lib/job-access'
import {
  nextStatusAfterReceipt,
  remainingBalance,
  toMoneySafe,
  validateOfflineReceipt,
} from '@/lib/offline-payments-helpers'

function money(value: number) {
  return Math.round(value * 100) / 100
}

export async function loadJobForCollection(jobId: string, membership: BusinessMembership) {
  const admin = createAdminClient()
  const { data: job } = await admin
    .from('payments')
    .select('id, business_id, customer_id, amount, amount_received, payment_status, job_status, assigned_to, crew_member, paid_method, paid_note, paid_at, completion_claimed_at')
    .eq('id', jobId)
    .maybeSingle()
  if (!job) return { ok: false as const, status: 404, error: 'Job not found.' }
  if (job.business_id !== membership.businessId) {
    return { ok: false as const, status: 403, error: 'That job is not on this business.' }
  }
  if (!crewCanChargeJob({ membership, assignedTo: job.assigned_to, crewMember: job.crew_member })) {
    return { ok: false as const, status: 403, error: 'You can only mark jobs assigned to you.' }
  }
  return { ok: true as const, job }
}

export async function recordOfflinePayment(params: {
  membership: BusinessMembership
  jobId: string
  method: string
  amount: number
  receivedOn?: string
  note?: string
  requestId?: string
}) {
  const loaded = await loadJobForCollection(params.jobId, params.membership)
  if (!loaded.ok) return loaded
  const job = loaded.job
  if (job.payment_status === 'charged' || job.payment_status === 'succeeded') {
    return { ok: false as const, status: 400, error: 'This job was already charged to a card.' }
  }
  const { cashMarkBlocked } = await import('@/lib/job-claim')
  const blocked = cashMarkBlocked(job)
  if (blocked) return { ok: false as const, status: 409, error: blocked }
  if (job.payment_status === 'refunded') {
    return { ok: false as const, status: 400, error: 'This job was refunded.' }
  }

  const remaining = remainingBalance(job)
  if (remaining <= 0) {
    return { ok: false as const, status: 400, error: 'This job is already marked paid.' }
  }
  const invalid = validateOfflineReceipt({ method: params.method, amount: params.amount, remaining })
  if (invalid) return { ok: false as const, status: 400, error: invalid }

  const admin = createAdminClient()
  if (params.requestId) {
    const { data: existing } = await admin
      .from('offline_payment_events')
      .select('id')
      .eq('payment_id', job.id)
      .eq('note', `request:${params.requestId}`)
      .maybeSingle()
    if (existing) {
      return { ok: true as const, alreadyRecorded: true, job }
    }
  }

  const received = money(Number(job.amount_received || 0) + Number(params.amount))
  const total = money(Number(job.amount || 0))
  const status = nextStatusAfterReceipt(total, received)
  const { resolveTimeZone, todayKey, formatBusinessDate } = await import('@/lib/timezone')
  const adminForZone = (await import('@/lib/supabase/server')).createAdminClient()
  const { data: zoneCompany } = await adminForZone.from('service_companies').select('timezone').eq('id', params.membership.businessId).maybeSingle()
  const timeZone = resolveTimeZone(zoneCompany?.timezone)
  const receivedOn = params.receivedOn || todayKey(timeZone)

  const { error: eventError } = await admin.from('offline_payment_events').insert({
    business_id: params.membership.businessId,
    payment_id: job.id,
    kind: job.payment_status === 'needs_review' ? 'review' : 'receipt',
    method: params.method,
    amount: money(Number(params.amount)),
    received_on: receivedOn,
    note: params.requestId ? `request:${params.requestId}` : (params.note || null),
    recorded_by: params.membership.user.id,
    recorded_by_name: params.membership.fullName,
  })
  if (eventError) {
    return { ok: false as const, status: 500, error: 'Could not save that payment. Nothing was marked paid. Try again.' }
  }

  const { data: updated, error } = await admin
    .from('payments')
    .update({
      amount_received: received,
      payment_status: status,
      paid_at: new Date(`${receivedOn}T12:00:00.000Z`).toISOString(),
      paid_method: params.method,
      paid_note: params.note || null,
      paid_by: params.membership.user.id,
      paid_by_name: params.membership.fullName,
      job_status: 'completed',
    })
    .eq('id', job.id)
    .eq('business_id', params.membership.businessId)
    .neq('job_status', 'completing')
    .eq('payment_status', job.payment_status)
    .select()
    .maybeSingle()

  if (error) {
    return { ok: false as const, status: 500, error: 'Could not mark that job paid. Try again.' }
  }
  if (!updated) {
    return { ok: false as const, status: 409, error: 'This job is being finished right now. Wait a moment and try again.' }
  }

  if (status === 'paid' || status === 'partial') {
    const { sendCustomerReceipt, recordOwnerActivity } = await import('@/lib/receipts')
    await sendCustomerReceipt({
      businessId: params.membership.businessId,
      customerId: updated.customer_id,
      paymentId: updated.id,
      kind: 'offline',
      amount: money(Number(params.amount)).toFixed(2),
      services: 'Service',
      date: formatBusinessDate(`${receivedOn}T12:00:00.000Z`, 'UTC'),
      paidHow: params.method,
    })
    await recordOwnerActivity({
      businessId: params.membership.businessId,
      paymentId: updated.id,
      kind: 'paid',
      label: 'Marked paid',
      amount: money(Number(params.amount)),
    })
  }

  return { ok: true as const, job: updated }
}

export async function undoOfflinePayment(params: {
  membership: BusinessMembership
  jobId: string
}) {
  if (params.membership.role !== 'owner') {
    return { ok: false as const, status: 403, error: 'Only the owner can undo a payment mark.' }
  }
  const loaded = await loadJobForCollection(params.jobId, params.membership)
  if (!loaded.ok) return loaded
  const admin = createAdminClient()
  const { data: last } = await admin
    .from('offline_payment_events')
    .select('*')
    .eq('payment_id', params.jobId)
    .in('kind', ['receipt', 'review'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (!last) return { ok: false as const, status: 400, error: 'There is no payment mark to undo.' }

  const received = Math.max(0, money(Number(loaded.job.amount_received || 0) - Number(last.amount || 0)))
  const status = nextStatusAfterReceipt(money(Number(loaded.job.amount || 0)), received)

  await admin.from('offline_payment_events').insert({
    business_id: params.membership.businessId,
    payment_id: params.jobId,
    kind: 'undo',
    method: last.method,
    amount: last.amount,
    received_on: last.received_on,
    note: 'Undo',
    recorded_by: params.membership.user.id,
    recorded_by_name: params.membership.fullName,
  })

  const { data: updated } = await admin
    .from('payments')
    .update({
      amount_received: received,
      payment_status: status,
      paid_method: received > 0 ? loaded.job.paid_method : null,
      paid_note: received > 0 ? loaded.job.paid_note : null,
    })
    .eq('id', params.jobId)
    .select()
    .single()

  return { ok: true as const, job: updated }
}

export async function markNeedsReview(params: {
  membership: BusinessMembership
  jobIds: string[]
  paid: boolean
  method?: string
}) {
  if (params.membership.role !== 'owner') {
    return { ok: false as const, status: 403, error: 'Only the owner can review old cash jobs.' }
  }
  const results = []
  for (const jobId of params.jobIds) {
    if (params.paid) {
      const loaded = await loadJobForCollection(jobId, params.membership)
      if (!loaded.ok) continue
      results.push(await recordOfflinePayment({
        membership: params.membership,
        jobId,
        method: params.method || 'cash',
        amount: Number(loaded.job.amount || 0),
      }))
    } else {
      const admin = createAdminClient()
      await admin.from('payments').update({
        payment_status: 'unpaid',
        amount_received: 0,
      }).eq('id', jobId).eq('business_id', params.membership.businessId).eq('payment_status', 'needs_review')
      results.push({ ok: true })
    }
  }
  return { ok: true as const, results }
}

export { toMoneySafe }
