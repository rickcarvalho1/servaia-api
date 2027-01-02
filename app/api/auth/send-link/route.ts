import { NextRequest, NextResponse } from 'next/server'
import { requireCustomerAccess } from '@/lib/auth'
import { sendCustomerCardLinkEmail } from '@/lib/card-link-email'

export async function POST(req: NextRequest) {
  try {
    const { customerId } = await req.json()

    if (!customerId) {
      return NextResponse.json({ error: 'customerId is required' }, { status: 400 })
    }

    const access = await requireCustomerAccess(customerId)
    if (!access.ok) return access.response

    const result = await sendCustomerCardLinkEmail({
      customerId,
      businessId: access.membership.businessId,
      resend: true,
    })

    if (!result.ok) {
      return NextResponse.json({ error: result.error, needsEmail: 'needsEmail' in result ? result.needsEmail : false }, { status: result.status })
    }

    return NextResponse.json({
      success: true,
      emailSent: result.emailSent,
      smsSent: false,
      authLink: 'cardLink' in result ? result.cardLink : undefined,
      message: result.message,
    })
  } catch (err) {
    console.error('send-link error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
