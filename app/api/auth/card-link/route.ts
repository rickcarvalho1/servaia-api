import { NextResponse } from 'next/server'
import { requireCustomerAccess, requireJobAccess } from '@/lib/auth'
import { createPaymentUpdateToken } from '@/lib/after-charge'
import { crewCanChargeJob } from '@/lib/job-access'

export async function POST(request: Request) {
  const body = await request.json()
  let customerId = body.customerId as string | undefined

  if (body.jobId) {
    const jobAccess = await requireJobAccess(body.jobId)
    if (!jobAccess.ok) return jobAccess.response
    if (!crewCanChargeJob({
      membership: jobAccess.membership,
      assignedTo: (jobAccess.job as any).assigned_to,
      crewMember: (jobAccess.job as any).crew_member,
    })) {
      return NextResponse.json({ error: 'You can only collect a card for jobs assigned to you.' }, { status: 403 })
    }
    customerId = jobAccess.job.customer_id
  }

  if (!customerId) {
    return NextResponse.json({ error: 'Pick a customer first.' }, { status: 400 })
  }

  const access = await requireCustomerAccess(customerId)
  if (!access.ok) return access.response

  const token = await createPaymentUpdateToken(customerId)
  const url = `${process.env.NEXT_PUBLIC_APP_URL || ''}/authorize/${token}`
  return NextResponse.json({
    success: true,
    url,
    token,
    message: 'Show this code or share the link. The customer types the card on their own phone.',
  })
}
