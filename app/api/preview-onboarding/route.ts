import { NextResponse } from 'next/server'
import { applyPreviewOnboardingState, localPreviewEnabled } from '@/lib/local-preview'

export async function POST(request: Request) {
  if (!localPreviewEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const body = await request.json().catch(() => ({}))
  const state = ['empty', 'partial', 'complete', 'reset'].includes(body.state) ? body.state : 'reset'
  return NextResponse.json(applyPreviewOnboardingState(state))
}
