import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireBusinessMember } from '@/lib/auth'
import { assertCanAddCustomers } from '@/lib/company'
import { validateCustomerContact } from '@/lib/customer-contact'
import { sendCustomerCardLinkEmail } from '@/lib/card-link-email'

export async function POST(request: Request) {
  try {
    const auth = await requireBusinessMember()
    if (!auth.ok) return auth.response

    const cap = await assertCanAddCustomers(auth.membership, 1)
    if (!cap.ok) return cap.response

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
      : 'card'
    const createRequestId = String(body.createRequestId || body.idempotencyKey || '').trim() || null

    const admin = createAdminClient()

    if (createRequestId) {
      const { data: existing } = await admin
        .from('customers')
        .select('*')
        .eq('business_id', auth.membership.businessId)
        .eq('create_request_id', createRequestId)
        .maybeSingle()
      if (existing) {
        const cardLink = existing.payment_method === 'card' && existing.email
          ? await sendCustomerCardLinkEmail({
              customerId: existing.id,
              businessId: auth.membership.businessId,
            })
          : null
        return NextResponse.json({
          success: true,
          customer: existing,
          duplicate: true,
          cardLink,
        })
      }
    }

    const { data: customer, error } = await admin
      .from('customers')
      .insert({
        business_id: auth.membership.businessId,
        full_name: fullName,
        phone: contact.phone,
        email: contact.email,
        address: String(body.address || '').trim() || null,
        notes: String(body.notes || '').trim() || null,
        card_status: paymentMethod === 'card' ? 'pending' : 'not_required',
        payment_method: paymentMethod,
        create_request_id: createRequestId,
      })
      .select()
      .single()

    if (error || !customer) {
      if (String(error?.message || '').includes('FREE_CUSTOMER_CAP')) {
        return NextResponse.json(
          { error: 'The Free plan includes 10 customers. Upgrade to Servaia Pro to add more.', upgradeRequired: true },
          { status: 402 },
        )
      }
      if (createRequestId && String(error?.message || '').toLowerCase().includes('duplicate')) {
        const { data: existing } = await admin
          .from('customers')
          .select('*')
          .eq('business_id', auth.membership.businessId)
          .eq('create_request_id', createRequestId)
          .maybeSingle()
        if (existing) {
          return NextResponse.json({ success: true, customer: existing, duplicate: true })
        }
      }
      return NextResponse.json({ error: error?.message || 'Failed to add customer' }, { status: 500 })
    }

    const services = Array.isArray(body.services) ? body.services : []
    if (services.length > 0) {
      const { saveCustomerPrices } = await import('@/lib/pricing-server')
      const saved = await saveCustomerPrices({
        businessId: auth.membership.businessId,
        customerId: customer.id,
        prices: services.map((service: { serviceId: string; price: number | string }) => ({
          serviceId: service.serviceId,
          price: parseFloat(String(service.price)) || 0,
        })),
      })
      if (!saved.ok) {
        return NextResponse.json({ error: saved.error }, { status: saved.status })
      }
    }

    let cardLink = null
    if (paymentMethod === 'card' && contact.email) {
      cardLink = await sendCustomerCardLinkEmail({
        customerId: customer.id,
        businessId: auth.membership.businessId,
      })
    }

    return NextResponse.json({ success: true, customer, cardLink })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to add customer'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
