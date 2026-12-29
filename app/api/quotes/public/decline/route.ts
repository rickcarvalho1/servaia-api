import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { declineQuoteByToken } from '@/lib/quote-payments'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const result = await declineQuoteByToken(createAdminClient(), String(body.token || ''))
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, state: 'state' in result ? result.state : undefined },
        { status: result.status },
      )
    }
    return NextResponse.json({ success: true, declined: true })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to decline this quote'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
