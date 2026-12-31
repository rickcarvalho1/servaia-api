import { toMoney } from '@/lib/pricing'

export type RaiseKind = 'percent' | 'dollars'
export type RaiseRounding = 'exact' | 'nearest_dollar' | 'nearest_five'
export type RaiseScope = 'defaults' | 'customers' | 'both'

export type RaiseInput = {
  kind: RaiseKind
  value: number
  rounding: RaiseRounding
  scope: RaiseScope
  serviceIds?: string[] | null
  includeRecurring?: boolean
}

export type PriceLine = {
  key: string
  kind: 'default' | 'customer' | 'recurring'
  serviceId?: string | null
  customerId?: string | null
  recurringPlanId?: string | null
  label: string
  oldPrice: number
  newPrice: number
}

export function roundRaisedPrice(amount: number, rounding: RaiseRounding): number {
  const safe = Math.max(0, amount)
  if (rounding === 'nearest_dollar') return Math.max(0, Math.round(safe))
  if (rounding === 'nearest_five') return Math.max(0, Math.round(safe / 5) * 5)
  return Math.max(0, Math.round(safe * 100) / 100)
}

export function applyRaise(oldPrice: number, input: Pick<RaiseInput, 'kind' | 'value' | 'rounding'>): number {
  const current = toMoney(oldPrice)
  const next = input.kind === 'percent'
    ? current * (1 + input.value / 100)
    : current + input.value
  return roundRaisedPrice(next, input.rounding)
}

export function previewRaise(params: {
  input: RaiseInput
  services: Array<{ id: string; name: string; default_price: number | string }>
  customerPrices: Array<{
    customer_id: string
    service_id: string
    price: number | string
    customer_name?: string | null
    service_name?: string | null
  }>
  recurringPlans?: Array<{
    id: string
    amount_cents: number
    description?: string | null
    customer_name?: string | null
    status?: string | null
  }>
}): PriceLine[] {
  const selected = params.input.serviceIds?.length
    ? new Set(params.input.serviceIds)
    : null
  const lines: PriceLine[] = []

  if (params.input.scope === 'defaults' || params.input.scope === 'both') {
    for (const service of params.services) {
      if (selected && !selected.has(service.id)) continue
      const oldPrice = toMoney(service.default_price)
      lines.push({
        key: `default:${service.id}`,
        kind: 'default',
        serviceId: service.id,
        label: service.name,
        oldPrice,
        newPrice: applyRaise(oldPrice, params.input),
      })
    }
  }

  if (params.input.scope === 'customers' || params.input.scope === 'both') {
    for (const row of params.customerPrices) {
      if (selected && !selected.has(row.service_id)) continue
      const oldPrice = toMoney(row.price)
      const customer = row.customer_name || 'Customer'
      const service = row.service_name || 'Service'
      lines.push({
        key: `customer:${row.customer_id}:${row.service_id}`,
        kind: 'customer',
        serviceId: row.service_id,
        customerId: row.customer_id,
        label: `${customer} · ${service}`,
        oldPrice,
        newPrice: applyRaise(oldPrice, params.input),
      })
    }
  }

  if (params.input.includeRecurring) {
    for (const plan of params.recurringPlans || []) {
      if (plan.status && plan.status !== 'active') continue
      const oldPrice = toMoney((plan.amount_cents || 0) / 100)
      lines.push({
        key: `recurring:${plan.id}`,
        kind: 'recurring',
        recurringPlanId: plan.id,
        label: `${plan.customer_name || 'Customer'} · ${plan.description || 'Repeat plan'}`,
        oldPrice,
        newPrice: applyRaise(oldPrice, params.input),
      })
    }
  }

  return lines
}

export function validateRaiseInput(input: Partial<RaiseInput>): string | null {
  if (input.kind !== 'percent' && input.kind !== 'dollars') return 'Choose percent or dollars.'
  if (!Number.isFinite(Number(input.value)) || Number(input.value) === 0) return 'Enter how much to raise prices.'
  if (!['exact', 'nearest_dollar', 'nearest_five'].includes(String(input.rounding))) {
    return 'Choose how to round the new prices.'
  }
  if (!['defaults', 'customers', 'both'].includes(String(input.scope))) {
    return 'Choose which prices to raise.'
  }
  return null
}

export function canUndoLine(currentPrice: number, appliedPrice: number): boolean {
  return toMoney(currentPrice) === toMoney(appliedPrice)
}
