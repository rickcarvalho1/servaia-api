import { NextResponse } from 'next/server'
import { requireCustomerAccess } from '@/lib/auth'
import { loadResolvedPrices } from '@/lib/pricing-server'

export async function GET(request: Request) {
  const customerId = new URL(request.url).searchParams.get('customerId')
  if (!customerId) {
    return NextResponse.json({ error: 'Pick a customer first.' }, { status: 400 })
  }
  const access = await requireCustomerAccess(customerId)
  if (!access.ok) return access.response
  const result = await loadResolvedPrices(access.membership.businessId, customerId)
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
  return NextResponse.json({ prices: result.prices })
}
