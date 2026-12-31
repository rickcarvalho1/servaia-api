import { createAdminClient } from '@/lib/supabase/server'
import { resolveCustomerPrices, type ResolvedPrice } from '@/lib/pricing'

export async function loadResolvedPrices(businessId: string, customerId: string): Promise<{
  ok: true
  prices: ResolvedPrice[]
} | { ok: false; error: string; status: number }> {
  const admin = createAdminClient()
  const { data: customer } = await admin
    .from('customers')
    .select('id, business_id, full_name, name')
    .eq('id', customerId)
    .maybeSingle()

  if (!customer) return { ok: false, error: 'Customer not found. Pick the customer again.', status: 404 }
  if (customer.business_id !== businessId) {
    return { ok: false, error: 'That customer is not on this business.', status: 403 }
  }

  const [{ data: services }, { data: overrides }] = await Promise.all([
    admin.from('services').select('id, name, default_price, emoji').eq('business_id', businessId).eq('active', true).order('sort_order'),
    admin.from('customer_services').select('service_id, price').eq('customer_id', customerId),
  ])

  return { ok: true, prices: resolveCustomerPrices(services || [], overrides || []) }
}

export async function assertServicesBelongToBusiness(businessId: string, serviceIds: string[]): Promise<boolean> {
  if (serviceIds.length === 0) return true
  const admin = createAdminClient()
  const { data } = await admin
    .from('services')
    .select('id')
    .eq('business_id', businessId)
    .in('id', serviceIds)
  return (data || []).length === new Set(serviceIds).size
}

export async function saveCustomerPrices(params: {
  businessId: string
  customerId: string
  prices: Array<{ serviceId: string; price: number | null }>
}): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const admin = createAdminClient()
  const { data: customer } = await admin
    .from('customers')
    .select('id, business_id')
    .eq('id', params.customerId)
    .maybeSingle()
  if (!customer) return { ok: false, error: 'Customer not found.', status: 404 }
  if (customer.business_id !== params.businessId) {
    return { ok: false, error: 'That customer is not on this business.', status: 403 }
  }

  const serviceIds = params.prices.map((row) => row.serviceId)
  const same = await assertServicesBelongToBusiness(params.businessId, serviceIds)
  if (!same) return { ok: false, error: 'One of those services is not on this business.', status: 403 }

  for (const row of params.prices) {
    if (row.price == null) {
      const { error } = await admin
        .from('customer_services')
        .delete()
        .eq('customer_id', params.customerId)
        .eq('service_id', row.serviceId)
      if (error) return { ok: false, error: 'Could not reset that price. Try again.', status: 500 }
      continue
    }
    if (!Number.isFinite(row.price) || row.price < 0) {
      return { ok: false, error: 'Enter a price of zero or more.', status: 400 }
    }
    const { error } = await admin.from('customer_services').upsert(
      {
        customer_id: params.customerId,
        service_id: row.serviceId,
        price: Math.round(row.price * 100) / 100,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'customer_id,service_id' },
    )
    if (error) return { ok: false, error: 'Could not save that price. The old price is still there. Try again.', status: 500 }
  }

  return { ok: true }
}
