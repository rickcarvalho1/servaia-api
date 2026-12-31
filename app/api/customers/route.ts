import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireBusinessMember } from '@/lib/auth'
import { assertCanAddCustomers } from '@/lib/company'

export async function POST(request: Request) {
  try {
    const auth = await requireBusinessMember()
    if (!auth.ok) return auth.response

    const cap = await assertCanAddCustomers(auth.membership, 1)
    if (!cap.ok) return cap.response

    const body = await request.json()
    const fullName = String(body.full_name || body.fullName || '').trim()
    const phone = String(body.phone || '').trim()
    if (!fullName || !phone) {
      return NextResponse.json({ error: 'Name and phone are required' }, { status: 400 })
    }

    const paymentMethod = ['card', 'cash_check', 'invoice'].includes(body.payment_method)
      ? body.payment_method
      : 'card'

    const admin = createAdminClient()
    const { data: customer, error } = await admin
      .from('customers')
      .insert({
        business_id: auth.membership.businessId,
        full_name: fullName,
        phone,
        email: body.email || null,
        address: body.address || null,
        notes: body.notes || null,
        card_status: paymentMethod === 'card' ? 'pending' : 'not_required',
        payment_method: paymentMethod,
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

    return NextResponse.json({ success: true, customer })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to add customer'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
