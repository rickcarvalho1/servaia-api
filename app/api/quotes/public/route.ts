import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { publicQuoteResponse } from '@/lib/quote-payments'

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token') || ''
  const result = await publicQuoteResponse(createAdminClient(), token)
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, state: result.state, quote: 'quote' in result ? result.quote : undefined },
      { status: result.status },
    )
  }
  return NextResponse.json({ state: result.state, quote: result.quote })
}

export async function POST(request: NextRequest) {
  const body = await request.json()
  const token = String(body.token || '')
  const result = await publicQuoteResponse(createAdminClient(), token)
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, state: result.state, quote: 'quote' in result ? result.quote : undefined },
      { status: result.status },
    )
  }
  return NextResponse.json({ state: result.state, quote: result.quote })
}
