import { NextResponse } from 'next/server'
import { requireJobAccess } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/server'
import { crewCanChargeJob } from '@/lib/job-access'

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const access = await requireJobAccess(id)
  if (!access.ok) return access.response
  if (!crewCanChargeJob({
    membership: access.membership,
    assignedTo: (access.job as any).assigned_to,
    crewMember: (access.job as any).crew_member,
  })) {
    return NextResponse.json({ error: 'You can only check jobs assigned to you.' }, { status: 403 })
  }

  const admin = createAdminClient()
  const { data: job } = await admin
    .from('payments')
    .select('id, payment_status, job_status, amount, amount_received, customers(card_status, card_last4, card_brand)')
    .eq('id', id)
    .maybeSingle()

  const customer = Array.isArray(job?.customers) ? job?.customers[0] : job?.customers
  const cardSaved = customer?.card_status === 'active' || customer?.card_status === 'authorized'
  const paid = ['charged', 'succeeded', 'paid'].includes(String(job?.payment_status || ''))

  return NextResponse.json({
    cardSaved,
    paid,
    cardLast4: customer?.card_last4 || null,
    paymentStatus: job?.payment_status,
    jobStatus: job?.job_status,
  })
}
