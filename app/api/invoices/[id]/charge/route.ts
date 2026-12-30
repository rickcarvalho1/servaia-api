import { NextResponse } from 'next/server'
import { requireProAccess } from '@/lib/company'
import { chargeInvoice } from '@/lib/billing-jobs'

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requireProAccess({ roles: ['owner', 'manager'], feature: 'Batch invoicing' })
  if (!access.ok) return access.response

  const { id } = await context.params
  const result = await chargeInvoice(id, access.membership.businessId)
  if (!result.ok) {
    return NextResponse.json({ error: result.error, code: 'code' in result ? result.code : undefined }, { status: result.status })
  }
  return NextResponse.json({ success: true, ...result })
}
