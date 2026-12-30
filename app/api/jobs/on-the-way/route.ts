import { NextResponse } from 'next/server'
import { requireJobAccess } from '@/lib/auth'
import { sendVisitMessage } from '@/lib/visit-messages-server'

export async function POST(request: Request) {
  const body = await request.json()
  const jobId = String(body.jobId || '')
  const access = await requireJobAccess(jobId)
  if (!access.ok) return access.response
  const minutes = [15, 30, 45].includes(Number(body.minutes)) ? Number(body.minutes) : null
  const result = await sendVisitMessage({ paymentId: jobId, kind: 'on_the_way', minutes })
  if (!result.ok) return NextResponse.json({ error: result.error, channel: result.channel }, { status: 409 })
  return NextResponse.json(result)
}
