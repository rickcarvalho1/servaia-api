import { NextResponse } from 'next/server'
import { requireCustomerAccess } from '@/lib/auth'
import { loadResolvedPrices, saveCustomerPrices } from '@/lib/pricing-server'

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const access = await requireCustomerAccess(id)
  if (!access.ok) return access.response
  const result = await loadResolvedPrices(access.membership.businessId, id)
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
  return NextResponse.json({ prices: result.prices })
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const access = await requireCustomerAccess(id)
  if (!access.ok) return access.response
  const body = await request.json()
  const prices = Array.isArray(body.prices)
    ? body.prices
    : body.serviceId
      ? [{ serviceId: body.serviceId, price: body.reset ? null : Number(body.price) }]
      : []
  if (prices.length === 0) {
    return NextResponse.json({ error: 'Enter a price to save.' }, { status: 400 })
  }
  const result = await saveCustomerPrices({
    businessId: access.membership.businessId,
    customerId: id,
    prices: prices.map((row: { serviceId: string; price: number | null; reset?: boolean }) => ({
      serviceId: row.serviceId,
      price: row.reset ? null : row.price,
    })),
  })
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
  const loaded = await loadResolvedPrices(access.membership.businessId, id)
  return NextResponse.json({ success: true, prices: loaded.ok ? loaded.prices : [] })
}
