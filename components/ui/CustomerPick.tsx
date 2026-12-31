'use client'

import { useMemo, useState } from 'react'

export function customerName(row: { full_name?: string | null; name?: string | null }) {
  return row.full_name || row.name || 'Customer'
}

export default function CustomerPick({
  customers,
  selectedId,
  onPick,
}: {
  customers: Array<{ id: string; full_name?: string | null; name?: string | null }>
  selectedId?: string | null
  onPick: (customer: any) => void
}) {
  const [query, setQuery] = useState('')
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return customers
    return customers.filter((row) => customerName(row).toLowerCase().includes(needle))
  }, [customers, query])

  return (
    <div className="sv-card space-y-2">
      <p className="font-semibold">Customer</p>
      {customers.length > 6 && (
        <input
          className="sv-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search customers"
          aria-label="Search customers"
        />
      )}
      {filtered.length === 0 && <p className="sv-muted text-sm">No matching customers.</p>}
      {filtered.map((row) => {
        const selected = selectedId === row.id
        return (
          <button
            key={row.id}
            type="button"
            className={`sv-pick ${selected ? 'sv-pick-on' : ''}`}
            onClick={() => onPick(row)}
          >
            <span>{customerName(row)}</span>
            {selected ? <span aria-hidden="true">✓</span> : null}
          </button>
        )
      })}
    </div>
  )
}

export function ServicePick({
  services,
  prices,
  picked,
  onToggle,
}: {
  services: Array<{ id: string; name: string; default_price?: number | string | null }>
  prices: Record<string, number>
  picked: Record<string, boolean>
  onToggle: (service: any) => void
}) {
  return (
    <div className="sv-card space-y-2">
      <p className="font-semibold">Service</p>
      {services.map((service) => {
        const selected = Boolean(picked[service.id])
        const price = prices[service.id] ?? Number(service.default_price || 0)
        return (
          <button
            key={service.id}
            type="button"
            className={`sv-pick ${selected ? 'sv-pick-on' : ''}`}
            onClick={() => onToggle(service)}
          >
            <span>{service.name} · ${Number(price).toFixed(2)}</span>
            {selected ? <span aria-hidden="true">✓</span> : null}
          </button>
        )
      })}
    </div>
  )
}
