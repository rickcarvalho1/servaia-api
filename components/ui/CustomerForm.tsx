'use client'

import { useEffect, useState } from 'react'
import { customerContactHint } from '@/lib/customer-contact'

export type CustomerFormValues = {
  full_name: string
  phone: string
  email: string
  address: string
  notes: string
  payment_method: string
  serviceId: string
  price: string
}

export default function CustomerForm({
  initial,
  services,
  submitLabel,
  saving,
  error,
  showCardLinkNote,
  onSubmit,
}: {
  initial?: Partial<CustomerFormValues>
  services: Array<{ id: string; name: string; default_price: number }>
  submitLabel: string
  saving: boolean
  error: string | null
  showCardLinkNote?: boolean
  onSubmit: (values: CustomerFormValues) => Promise<void> | void
}) {
  const [smsEnabled, setSmsEnabled] = useState(false)
  const [values, setValues] = useState<CustomerFormValues>({
    full_name: initial?.full_name || '',
    phone: initial?.phone || '',
    email: initial?.email || '',
    address: initial?.address || '',
    notes: initial?.notes || '',
    payment_method: initial?.payment_method || 'card',
    serviceId: initial?.serviceId || services[0]?.id || '',
    price: initial?.price || (services[0] ? String(services[0].default_price) : ''),
  })

  useEffect(() => {
    fetch('/api/settings/reminders')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setSmsEnabled(Boolean(data?.smsEnabled)))
      .catch(() => setSmsEnabled(false))
  }, [])

  const serviceId = values.serviceId || services[0]?.id || ''
  const price = values.price || (services[0] ? String(services[0].default_price) : '')

  function set<K extends keyof CustomerFormValues>(key: K, value: CustomerFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }))
  }

  const cardCustomer = values.payment_method === 'card'
  const firstName = values.full_name.trim().split(' ')[0]

  return (
    <form
      className="sv-card space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit({ ...values, serviceId, price })
      }}
    >
      <label className="block text-sm">Name
        <input className="sv-input mt-1" value={values.full_name} onChange={(e) => set('full_name', e.target.value)} required />
      </label>
      <label className="block text-sm">Email
        <input className="sv-input mt-1" type="email" value={values.email} onChange={(e) => set('email', e.target.value)} required={!smsEnabled} />
      </label>
      <p className="sv-muted text-sm">{customerContactHint(smsEnabled)}</p>
      <label className="block text-sm">Phone <span className="sv-muted">{smsEnabled ? '' : '(optional)'}</span>
        <input className="sv-input mt-1" type="tel" value={values.phone} onChange={(e) => set('phone', e.target.value)} required={smsEnabled && !values.email} />
      </label>
      <label className="block text-sm">Address
        <input className="sv-input mt-1" value={values.address} onChange={(e) => set('address', e.target.value)} />
      </label>
      <label className="block text-sm">Notes
        <textarea className="sv-input mt-1 py-3" rows={2} value={values.notes} onChange={(e) => set('notes', e.target.value)} />
      </label>
      <label className="block text-sm">Payment
        <select className="sv-input mt-1" value={values.payment_method} onChange={(e) => set('payment_method', e.target.value)}>
          <option value="card">Card</option>
          <option value="cash_check">Cash or check</option>
          <option value="invoice">Invoice</option>
        </select>
      </label>
      {services.length > 0 && (
        <>
          <label className="block text-sm">Usual service
            <select
              className="sv-input mt-1"
              value={serviceId}
              onChange={(e) => {
                const next = services.find((service) => service.id === e.target.value)
                setValues((current) => ({
                  ...current,
                  serviceId: e.target.value,
                  price: next ? String(next.default_price) : current.price,
                }))
              }}
            >
              {services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
            </select>
          </label>
          <label className="block text-sm">Their price
            <input className="sv-input mt-1" inputMode="decimal" value={price} onChange={(e) => set('price', e.target.value)} />
          </label>
        </>
      )}
      {showCardLinkNote && cardCustomer && (
        <p className="text-sm">
          {firstName
            ? `Servaia will email ${firstName} a secure link to save their card. They are not charged when they save it.`
            : 'Servaia will email this customer a secure link to save their card. They are not charged when they save it.'}
        </p>
      )}
      {error && <p className="sv-error">{error}</p>}
      <button className="sv-btn sv-btn-primary w-full" disabled={saving}>{saving ? 'Saving…' : submitLabel}</button>
    </form>
  )
}
