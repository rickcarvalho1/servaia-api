/**
 * Shared customer price lookup.
 * A saved customer price wins; otherwise the service default is used.
 */

export type PricedService = {
  id: string
  name: string
  default_price: number | string
  emoji?: string | null
}

export type CustomerPriceRow = {
  service_id: string
  price: number | string
}

export type ResolvedPrice = {
  serviceId: string
  name: string
  price: number
  defaultPrice: number
  isCustom: boolean
}

export function toMoney(value: number | string | null | undefined): number {
  const parsed = typeof value === 'string' ? parseFloat(value) : Number(value)
  if (!Number.isFinite(parsed)) return 0
  return Math.round(parsed * 100) / 100
}

export function resolveServicePrice(
  defaultPrice: number | string,
  customPrice?: number | string | null,
): { price: number; isCustom: boolean; defaultPrice: number } {
  const fallback = toMoney(defaultPrice)
  if (customPrice === undefined || customPrice === null || customPrice === '') {
    return { price: fallback, isCustom: false, defaultPrice: fallback }
  }
  return { price: toMoney(customPrice), isCustom: true, defaultPrice: fallback }
}

export function resolveCustomerPrices(
  services: PricedService[],
  overrides: CustomerPriceRow[] | null | undefined,
): ResolvedPrice[] {
  const map = new Map<string, number>()
  for (const row of overrides || []) {
    if (!row?.service_id) continue
    map.set(row.service_id, toMoney(row.price))
  }
  return services.map((service) => {
    const resolved = resolveServicePrice(service.default_price, map.get(service.id))
    return {
      serviceId: service.id,
      name: service.name,
      price: resolved.price,
      defaultPrice: resolved.defaultPrice,
      isCustom: resolved.isCustom,
    }
  })
}

export function priceForService(
  service: PricedService,
  overrides: CustomerPriceRow[] | null | undefined,
): ResolvedPrice {
  return resolveCustomerPrices([service], overrides)[0]
}

export function pricesDiffer(a: number | string, b: number | string): boolean {
  return toMoney(a) !== toMoney(b)
}
