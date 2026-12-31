import { NextResponse } from 'next/server'
import { requireBusinessMember } from '@/lib/auth'
import { markNeedsReview, recordOfflinePayment, undoOfflinePayment } from '@/lib/offline-payments-server'

export async function POST(request: Request) {
  const auth = await requireBusinessMember()
  if (!auth.ok) return auth.response
  const body = await request.json()

  if (body.undo) {
    const result = await undoOfflinePayment({ membership: auth.membership, jobId: body.jobId })
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json({ success: true, job: result.job })
  }

  if (Array.isArray(body.jobIds)) {
    const result = await markNeedsReview({
      membership: auth.membership,
      jobIds: body.jobIds,
      paid: Boolean(body.paid),
      method: body.method,
    })
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json({ success: true })
  }

  if (!body.jobId) return NextResponse.json({ error: 'Pick a job first.' }, { status: 400 })

  const result = await recordOfflinePayment({
    membership: auth.membership,
    jobId: body.jobId,
    method: body.method,
    amount: Number(body.amount),
    receivedOn: body.receivedOn,
    note: body.note,
    requestId: body.requestId,
  })
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
  return NextResponse.json({ success: true, job: result.job, alreadyRecorded: Boolean((result as any).alreadyRecorded) })
}
