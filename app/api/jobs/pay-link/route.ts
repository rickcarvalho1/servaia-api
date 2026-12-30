import { NextResponse } from 'next/server'
import { requireJobAccess } from '@/lib/auth'
import { crewCanChargeJob } from '@/lib/job-access'
import { createJobPayToken } from '@/lib/job-pay'

export async function POST(request: Request) {
  const { jobId } = await request.json()
  if (!jobId) return NextResponse.json({ error: 'Pick a job first.' }, { status: 400 })
  const access = await requireJobAccess(jobId)
  if (!access.ok) return access.response
  if (!crewCanChargeJob({
    membership: access.membership,
    assignedTo: (access.job as any).assigned_to,
    crewMember: (access.job as any).crew_member,
  })) {
    return NextResponse.json({ error: 'You can only collect a card for jobs assigned to you.' }, { status: 403 })
  }
  const created = await createJobPayToken({
    businessId: access.membership.businessId,
    customerId: access.job.customer_id,
    jobId,
  })
  const url = `${process.env.NEXT_PUBLIC_APP_URL || ''}/pay/${created.token}`
  return NextResponse.json({ url, expiresAt: created.expiresAt })
}
