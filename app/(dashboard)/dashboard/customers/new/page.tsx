'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import CustomerForm, { type CustomerFormValues } from '@/components/ui/CustomerForm'
import OnboardingTip from '@/components/OnboardingTip'

export default function NewCustomerPage() {
  const supabase = createClient()
  const [services, setServices] = useState<any[]>([])
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  const [firstRun] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('first') === '1')
  const requestIdRef = useRef<string | null>(null)

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase.from('team_members').select('service_companies(id)').eq('user_id', user.id).single()
      const bizId = (member?.service_companies as any)?.id
      const { data } = await supabase.from('services').select('id, name, default_price').eq('business_id', bizId).eq('active', true).order('sort_order')
      setServices(data || [])
    }
    load()
  }, [])

  async function save(values: CustomerFormValues) {
    if (saving) return
    setSaving(true)
    setError(null)
    if (!requestIdRef.current) requestIdRef.current = crypto.randomUUID()
    const res = await fetch('/api/customers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        full_name: values.full_name,
        phone: values.phone,
        email: values.email,
        address: values.address || null,
        notes: values.notes || null,
        payment_method: values.payment_method,
        createRequestId: requestIdRef.current,
        services: values.serviceId ? [{ serviceId: values.serviceId, price: values.price }] : [],
      }),
    })
    const data = await res.json()
    setSaving(false)
    if (!res.ok) {
      setError(data.error || 'Could not add that customer.')
      return
    }
    setDone(data)
  }

  if (done) {
    const email = done.customer?.email
    const emailed = Boolean(done.cardLink?.emailSent)
    const cardMessage = done.cardLink?.message
    return (
      <div className="sv-page space-y-4">
        <h1 className="sv-title">Customer added</h1>
        {emailed && email && (
          <div className="sv-card space-y-2">
            <p className="font-semibold">Card link emailed to {email}</p>
            <p className="sv-muted text-sm">They can save a card from that email. You are ready to charge after the card is saved.</p>
          </div>
        )}
        {!emailed && done.customer?.payment_method === 'card' && (
          <div className="sv-card space-y-2">
            <p className="font-semibold">Customer saved</p>
            <p className="sv-muted text-sm">{cardMessage || done.cardLink?.error || 'Open their page to email the card link or show a card code.'}</p>
          </div>
        )}
        <Link href={done.customer?.id ? `/dashboard/customers/${done.customer.id}` : '/dashboard/customers'} className="sv-btn sv-btn-primary w-full">
          Open customer
        </Link>
        <Link href={firstRun ? '/dashboard/jobs/new' : '/dashboard/customers'} className="sv-btn sv-btn-secondary w-full">
          {firstRun ? 'Charge a job' : 'Back to customers'}
        </Link>
      </div>
    )
  }

  return (
    <div className="sv-page space-y-4">
      <Link href={firstRun ? '/dashboard' : '/dashboard/customers'} className="text-sm sv-muted">{firstRun ? 'Home' : 'Customers'}</Link>
      <h1 className="sv-title">{firstRun ? 'Add your first customer' : 'Add customer'}</h1>
      <p className="sv-muted text-sm">Add their email. Servaia emails them a link to save their card.</p>
      <OnboardingTip />
      <CustomerForm
        services={services}
        submitLabel="Add customer"
        saving={saving}
        error={error}
        showCardLinkNote
        onSubmit={save}
      />
    </div>
  )
}
