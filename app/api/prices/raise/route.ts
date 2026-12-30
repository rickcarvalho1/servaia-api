import { NextResponse } from 'next/server'
import { requireBusinessMember } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/server'
import { previewRaise, validateRaiseInput, type RaiseInput } from '@/lib/raise-prices'

async function loadPreviewData(businessId: string) {
  const admin = createAdminClient()
  const [{ data: services }, { data: customerPrices }, { data: plans }] = await Promise.all([
    admin.from('services').select('id, name, default_price').eq('business_id', businessId).order('sort_order'),
    admin.from('customer_services').select('customer_id, service_id, price'),
    admin.from('recurring_plans').select('id, amount_cents, description, status, customers(full_name, name)').eq('business_id', businessId),
  ])
  const { data: customers } = await admin.from('customers').select('id, full_name, name, business_id').eq('business_id', businessId)
  const customerById = new Map((customers || []).map((row: any) => [row.id, row]))
  const serviceById = new Map((services || []).map((row: any) => [row.id, row]))
  const scopedCustomerPrices = (customerPrices || []).filter((row: any) => customerById.has(row.customer_id) && serviceById.has(row.service_id)).map((row: any) => {
    const customer = customerById.get(row.customer_id) as { full_name?: string | null; name?: string | null } | undefined
    const service = serviceById.get(row.service_id) as { name?: string | null } | undefined
    return {
      customer_id: row.customer_id,
      service_id: row.service_id,
      price: row.price,
      customer_name: customer?.full_name || customer?.name,
      service_name: service?.name,
    }
  })
  return {
    services: services || [],
    customerPrices: scopedCustomerPrices,
    recurringPlans: (plans || []).map((plan: any) => {
      const customer = Array.isArray(plan.customers) ? plan.customers[0] : plan.customers
      return {
        id: plan.id,
        amount_cents: plan.amount_cents,
        description: plan.description,
        status: plan.status,
        customer_name: customer?.full_name || customer?.name,
      }
    }),
  }
}

export async function POST(request: Request) {
  const auth = await requireBusinessMember({ roles: ['owner'] })
  if (!auth.ok) return auth.response
  const body = await request.json()
  const input: RaiseInput = {
    kind: body.kind,
    value: Number(body.value),
    rounding: body.rounding,
    scope: body.scope,
    serviceIds: Array.isArray(body.serviceIds) ? body.serviceIds : null,
    includeRecurring: Boolean(body.includeRecurring),
  }
  const invalid = validateRaiseInput(input)
  if (invalid) return NextResponse.json({ error: invalid }, { status: 400 })

  const data = await loadPreviewData(auth.membership.businessId)
  const preview = previewRaise({ input, ...data })

  if (body.previewOnly) {
    return NextResponse.json({
      preview,
      recurringReminder: input.includeRecurring
        ? 'Tell those customers before the next charge. Servaia will not send that note for you.'
        : null,
    })
  }

  const requestId = String(body.requestId || '').trim()
  if (!requestId) {
    return NextResponse.json({ error: 'Try the raise again. The first tap did not finish.' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: batchId, error } = await admin.rpc('apply_price_raise', {
    p_business_id: auth.membership.businessId,
    p_request_id: requestId,
    p_kind: input.kind,
    p_value: input.value,
    p_rounding: input.rounding,
    p_scope: input.scope,
    p_service_ids: input.serviceIds?.length ? input.serviceIds : null,
    p_include_recurring: Boolean(input.includeRecurring),
    p_created_by: auth.membership.user.id,
  })

  if (error) {
    return NextResponse.json({
      error: 'Prices were not changed. Nothing already sent, scheduled, or paid was touched. Try again.',
    }, { status: 500 })
  }

  const { data: seriesRows } = await admin.from('visit_series').select('id, customer_id, fixed_price, services').eq('business_id', auth.membership.businessId).in('status', ['active', 'paused'])
  for (const series of seriesRows || []) {
    const services = Array.isArray(series.services) ? series.services : []
    const nextServices = []
    for (const line of services) {
      if (!line.serviceId) {
        nextServices.push(line)
        continue
      }
      const { data: price } = await admin.from('customer_services').select('price').eq('customer_id', series.customer_id).eq('service_id', line.serviceId).maybeSingle()
      nextServices.push({ ...line, price: price?.price != null ? Number(price.price) : line.price })
    }
    await admin.from('visit_series').update({ services: nextServices }).eq('id', series.id)
  }

  return NextResponse.json({ success: true, batchId, preview })
}
