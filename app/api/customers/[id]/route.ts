import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireCustomerAccess } from '@/lib/auth'
import { validateCustomerContact } from '@/lib/customer-contact'

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params
  const access = await requireCustomerAccess(id)
  if (!access.ok) return access.response

  const body = await request.json()
  const fullName = String(body.full_name || body.fullName || '').trim()
  if (!fullName) {
    return NextResponse.json({ error: 'Name is required' }, { status: 400 })
  }

  const contact = validateCustomerContact({ email: body.email, phone: body.phone })
  if (!contact.ok) {
    return NextResponse.json({ error: contact.error }, { status: 400 })
  }

  const paymentMethod = ['card', 'cash_check', 'invoice'].includes(body.payment_method)
    ? body.payment_method
    : access.customer.payment_method || 'card'

  const admin = createAdminClient()
  const { data: customer, error } = await admin
    .from('customers')
    .update({
      full_name: fullName,
      phone: contact.phone,
      email: contact.email,
      address: String(body.address || '').trim() || null,
      notes: String(body.notes || '').trim() || null,
      payment_method: paymentMethod,
      card_status: paymentMethod === 'card'
        ? (access.customer.card_status === 'not_required' ? 'pending' : access.customer.card_status)
        : 'not_required',
    })
    .eq('id', id)
    .eq('business_id', access.membership.businessId)
    .select()
    .single()

  if (error || !customer) {
    return NextResponse.json({ error: error?.message || 'Could not save that customer.' }, { status: 500 })
  }

  return NextResponse.json({ success: true, customer })
}
