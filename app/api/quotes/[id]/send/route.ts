import { NextResponse } from 'next/server'
import { requireBusinessMember } from '@/lib/auth'
import { sendQuoteLink } from '@/lib/quote-payments'

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireBusinessMember({ roles: ['owner', 'manager'] })
  if (!auth.ok) return auth.response

  const { id } = await context.params
  const result = await sendQuoteLink({
    quoteId: id,
    businessId: auth.membership.businessId,
  })

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status })
  }

  return NextResponse.json({
    success: true,
    quoteUrl: result.quoteUrl,
    smsSent: result.smsSent,
    emailSent: result.emailSent,
    expiresAt: result.expiresAt,
    message:
      result.smsSent || result.emailSent
        ? 'Quote link sent.'
        : 'Quote link is ready to copy. Messaging is not configured in this environment.',
  })
}
