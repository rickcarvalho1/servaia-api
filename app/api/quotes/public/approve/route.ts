import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { approveQuoteWithSavedCard } from '@/lib/quote-payments'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const result = await approveQuoteWithSavedCard(createAdminClient(), {
      token: String(body.token || ''),
      setupIntentId: body.setupIntentId ? String(body.setupIntentId) : null,
      consent: Boolean(body.consent),
      smsOptIn: Boolean(body.smsOptIn),
      smsPhone: body.smsPhone ? String(body.smsPhone) : null,
    })
    if (!result.ok) {
      return NextResponse.json(
        {
          error: result.error,
          state: 'state' in result ? result.state : undefined,
          needsAction: 'needsAction' in result ? result.needsAction : undefined,
        },
        { status: result.status },
      )
    }
    return NextResponse.json({
      success: true,
      jobId: result.jobId,
      alreadyApproved: 'alreadyApproved' in result ? Boolean(result.alreadyApproved) : false,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to approve this quote'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
