import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { confirmQuoteDepositFromClient } from '@/lib/quote-payments'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    if (!body.token || !body.paymentIntentId) {
      return NextResponse.json({ error: 'token and paymentIntentId are required' }, { status: 400 })
    }
    const result = await confirmQuoteDepositFromClient(
      createAdminClient(),
      String(body.token),
      String(body.paymentIntentId),
      { smsOptIn: Boolean(body.smsOptIn), smsPhone: body.smsPhone ? String(body.smsPhone) : null },
    )
    if (!result.ok) {
      return NextResponse.json(
        {
          error: result.error,
          needsAction: 'needsAction' in result ? result.needsAction : undefined,
        },
        { status: 'status' in result && result.status ? result.status : 402 },
      )
    }
    return NextResponse.json({ success: true, jobId: result.jobId })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to confirm the deposit'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
