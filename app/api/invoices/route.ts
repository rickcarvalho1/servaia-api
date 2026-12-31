import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireCustomerAccess } from '@/lib/auth'
import { requireProAccess } from '@/lib/company'
import { dollarsToCents } from '@/lib/fees'

type LineInput = { description?: string; quantity?: number | string; price?: number | string; unitPrice?: number | string }

export async function GET() {
  const access = await requireProAccess({ feature: 'Batch invoicing' })
  if (!access.ok) return access.response

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('invoices')
    .select('*, customers(full_name, name), invoice_line_items(*)')
    .eq('business_id', access.membership.businessId)
    .order('created_at', { ascending: false })
    .limit(50)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ invoices: data || [] })
}

export async function POST(request: Request) {
  const access = await requireProAccess({ roles: ['owner', 'manager'], feature: 'Batch invoicing' })
  if (!access.ok) return access.response

  const body = await request.json()
  const customerId = String(body.customerId || '')
  const lines = Array.isArray(body.lineItems) ? (body.lineItems as LineInput[]) : []
  if (!customerId || lines.length === 0) {
    return NextResponse.json({ error: 'customerId and lineItems are required' }, { status: 400 })
  }

  const customerAccess = await requireCustomerAccess(customerId)
  if (!customerAccess.ok) return customerAccess.response
  if (customerAccess.customer.business_id !== access.membership.businessId) {
    return NextResponse.json({ error: 'Customer does not belong to this business' }, { status: 403 })
  }

  const prepared = lines
    .map((line) => ({
      description: String(line.description || '').trim(),
      quantity: Number(line.quantity ?? 1),
      unit_price_cents: dollarsToCents(line.unitPrice ?? line.price ?? 0),
    }))
    .filter((line) => line.description && line.quantity > 0)

  const totalCents = prepared.reduce((sum, line) => sum + Math.round(line.quantity * line.unit_price_cents), 0)
  if (prepared.length === 0 || totalCents <= 0) {
    return NextResponse.json({ error: 'Add at least one line item with a price' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: invoice, error } = await admin
    .from('invoices')
    .insert({
      business_id: access.membership.businessId,
      customer_id: customerId,
      status: 'draft',
      total_cents: totalCents,
      notes: body.notes || null,
    })
    .select()
    .single()

  if (error || !invoice) {
    return NextResponse.json({ error: error?.message || 'Failed to create invoice' }, { status: 500 })
  }

  await admin.from('invoice_line_items').insert(
    prepared.map((line) => ({ ...line, invoice_id: invoice.id })),
  )

  return NextResponse.json({
    success: true,
    invoice: { ...invoice, line_items: prepared, total_cents: totalCents },
    previewTotalCents: totalCents,
  })
}
