import { NextResponse } from 'next/server'
import { requireCustomerAccess } from '@/lib/auth'
import { sendCustomerCardLinkEmail } from '@/lib/card-link-email'

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params
  const access = await requireCustomerAccess(id)
  if (!access.ok) return access.response

  const result = await sendCustomerCardLinkEmail({
    customerId: id,
    businessId: access.membership.businessId,
    resend: true,
  })

  if (!result.ok) {
    return NextResponse.json({ error: result.error, needsEmail: 'needsEmail' in result ? result.needsEmail : false }, { status: result.status })
  }

  return NextResponse.json(result)
}
