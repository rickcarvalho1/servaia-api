import { NextResponse } from 'next/server'
import { requireJobAccess } from '@/lib/auth'
import { cancelJob } from '@/lib/cancel-server'

export async function POST(request: Request) {
  const body = await request.json()
  const jobId = String(body.jobId || '')
  if (!jobId) return NextResponse.json({ error: 'Pick a job first.' }, { status: 400 })
  const access = await requireJobAccess(jobId)
  if (!access.ok) return access.response
  const action = body.action === 'charge' || body.action === 'waive' ? body.action : 'offer'
  const result = await cancelJob({ jobId, businessId: access.membership.businessId, action })
  if (!result.ok) return NextResponse.json({ error: result.error, code: 'code' in result ? result.code : undefined }, { status: result.status })
  return NextResponse.json(result)
}
