import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { createQuoteSetupIntent } from '@/lib/quote-payments'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const result = await createQuoteSetupIntent(createAdminClient(), String(body.token || ''))
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, state: 'state' in result ? result.state : undefined },
        { status: result.status },
      )
    }
    return NextResponse.json({ clientSecret: result.clientSecret, setupIntentId: result.setupIntentId, preview: 'preview' in result ? Boolean(result.preview) : false })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to start card setup'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
