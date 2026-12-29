import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireBusinessMember } from '@/lib/auth'
import { buildQuoteMoney, quoteBelongsToBusiness, quoteIsEditable } from '@/lib/quotes'
import { loadQuoteById } from '@/lib/quote-payments'

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireBusinessMember()
  if (!auth.ok) return auth.response

  const { id } = await context.params
  const admin = createAdminClient()
  const quote = await loadQuoteById(admin, id, auth.membership.businessId)
  if (!quote || !quoteBelongsToBusiness(quote.business_id, auth.membership.businessId)) {
    return NextResponse.json({ error: 'Quote not found' }, { status: 404 })
  }

  return NextResponse.json({ quote })
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireBusinessMember({ roles: ['owner', 'manager'] })
  if (!auth.ok) return auth.response

  const { id } = await context.params
  const admin = createAdminClient()
  const quote = await loadQuoteById(admin, id, auth.membership.businessId)
  if (!quote || !quoteBelongsToBusiness(quote.business_id, auth.membership.businessId)) {
    return NextResponse.json({ error: 'Quote not found' }, { status: 404 })
  }
  if (!quoteIsEditable(quote.status)) {
    return NextResponse.json({ error: 'This quote is locked and cannot be edited.' }, { status: 409 })
  }

  const body = await request.json()
  const money = buildQuoteMoney(
    Array.isArray(body.lineItems) ? body.lineItems : quote.quote_line_items,
    body.depositCents ?? body.deposit ?? quote.deposit_cents,
  )
  if (!money.ok) {
    return NextResponse.json({ error: money.error }, { status: 400 })
  }

  const { error } = await admin
    .from('quotes')
    .update({
      notes: body.notes != null ? String(body.notes) : quote.notes,
      total_cents: money.money.totalCents,
      deposit_cents: money.money.depositCents,
      deposit_status: money.money.depositCents > 0 ? 'pending' : 'none',
    })
    .eq('id', quote.id)
    .eq('business_id', auth.membership.businessId)
    .eq('status', 'draft')

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  await admin.from('quote_line_items').delete().eq('quote_id', quote.id)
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
    return NextResponse.json({ error: lineError.message }, { status: 500 })
  }

  const updated = await loadQuoteById(admin, quote.id, auth.membership.businessId)
  return NextResponse.json({ success: true, quote: updated })
}
