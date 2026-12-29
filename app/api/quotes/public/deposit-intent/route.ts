import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { createQuoteDepositIntent } from '@/lib/quote-payments'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const result = await createQuoteDepositIntent(
      createAdminClient(),
      String(body.token || ''),
      Boolean(body.consent),
    )
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, state: 'state' in result ? result.state : undefined },
        { status: result.status },
      )
    }
    return NextResponse.json(result)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to start the deposit payment'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
