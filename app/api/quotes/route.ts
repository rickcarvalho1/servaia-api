import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireBusinessMember, requireCustomerAccess } from '@/lib/auth'
import { buildQuoteMoney } from '@/lib/quotes'

export async function GET() {
  const auth = await requireBusinessMember()
  if (!auth.ok) return auth.response

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('quotes')
    .select('*, customers(full_name, name), quote_line_items(*)')
    .eq('business_id', auth.membership.businessId)
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ quotes: data || [] })
}

export async function POST(request: Request) {
  const auth = await requireBusinessMember({ roles: ['owner', 'manager'] })
  if (!auth.ok) return auth.response

  const body = await request.json()
  const customerId = String(body.customerId || '')
  if (!customerId) {
    return NextResponse.json({ error: 'customerId is required' }, { status: 400 })
  }

  const customerAccess = await requireCustomerAccess(customerId)
  if (!customerAccess.ok) return customerAccess.response
  if (customerAccess.customer.business_id !== auth.membership.businessId) {
    return NextResponse.json({ error: 'Customer does not belong to this business' }, { status: 403 })
  }

  const money = buildQuoteMoney(Array.isArray(body.lineItems) ? body.lineItems : [], body.depositCents ?? body.deposit)
  if (!money.ok) {
    return NextResponse.json({ error: money.error }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: quote, error } = await admin
    .from('quotes')
    .insert({
      business_id: auth.membership.businessId,
      customer_id: customerId,
      status: 'draft',
      notes: body.notes ? String(body.notes) : null,
      total_cents: money.money.totalCents,
      deposit_cents: money.money.depositCents,
      deposit_status: money.money.depositCents > 0 ? 'pending' : 'none',
    })
    .select()
    .single()

  if (error || !quote) {
    return NextResponse.json({ error: error?.message || 'Failed to create quote' }, { status: 500 })
  }

  const { error: lineError } = await admin.from('quote_line_items').insert(
    money.money.lines.map((line, index) => ({
      quote_id: quote.id,
      description: line.description,
      quantity: line.quantity,
      unit_price_cents: line.unit_price_cents,
      sort_order: index,
    })),
  )

  if (lineError) {
    await admin.from('quotes').delete().eq('id', quote.id).eq('status', 'draft')
    return NextResponse.json({ error: lineError.message }, { status: 500 })
  }

  return NextResponse.json({
    success: true,
    quote: { ...quote, line_items: money.money.lines },
    totalCents: money.money.totalCents,
    depositCents: money.money.depositCents,
    remainingCents: money.money.remainingCents,
  })
}
