'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { calculateSurchargeCents, dollarsToCents } from '@/lib/fees'
import { ArrowLeft, Plus, Trash2, CheckCircle2 } from 'lucide-react'

export default function NewJobPage() {
  const router   = useRouter()
  const supabase = createClient()

  const [customers, setCustomers]   = useState<any[]>([])
  const [services, setServices]     = useState<any[]>([])
  const [selectedCustomer, setSelectedCustomer] = useState<any>(null)
  const [selectedServices, setSelectedServices] = useState<any[]>([])
  const [addons, setAddons]         = useState<{ name: string; price: string }[]>([])
  const [crewMember, setCrewMember] = useState('')
  const [notes, setNotes]           = useState('')
  const [loading, setLoading]       = useState(true)
  const [charging, setCharging]     = useState(false)
  const [error, setError]           = useState<string | null>(null)
  const [success, setSuccess]       = useState<any>(null)
  const [businessId, setBusinessId] = useState('')
  const [surchargeEnabled, setSurchargeEnabled] = useState(false)
  const [surchargePercentage, setSurchargePercentage] = useState(3.5)
  const [customerPrices, setCustomerPrices] = useState<Record<string, number>>({})
  const chargeKeyRef = useRef<string | null>(null)

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      const { data: member } = await supabase
        .from('team_members')
        .select('full_name, service_companies(id, surcharge_enabled, surcharge_percentage)')
        .eq('user_id', user.id)
        .single()

      if (!member) return
      const company = member.service_companies as any
      const bizId = company.id
      setBusinessId(bizId)
      setSurchargeEnabled(!!company.surcharge_enabled)
      setSurchargePercentage(parseFloat(company.surcharge_percentage) || 3.5)
      setCrewMember(member.full_name)

      const [{ data: custs }, { data: svcs }] = await Promise.all([
        supabase.from('customers').select('*').eq('business_id', bizId).order('full_name'),
        supabase.from('services').select('*').eq('business_id', bizId).eq('active', true).order('sort_order'),
      ])

      setCustomers(custs || [])
      setServices(svcs || [])
      setLoading(false)
    }
    load()
  }, [])

  // When customer changes, load their custom pricing
  useEffect(() => {
    if (!selectedCustomer) {
      setCustomerPrices({})
      setSelectedServices([])
      return
    }
    async function loadCustomerPrices() {
      const { data } = await supabase
        .from('customer_services')
        .select('service_id, price')
        .eq('customer_id', selectedCustomer.id)
      const priceMap: Record<string, number> = {}
      if (data) {
        data.forEach((row: any) => {
          priceMap[row.service_id] = row.price
        })
      }
      setCustomerPrices(priceMap)
      setSelectedServices([])
    }
    loadCustomerPrices()
  }, [selectedCustomer])

  function getServicePrice(svc: any): number {
    return customerPrices[svc.id] !== undefined ? customerPrices[svc.id] : svc.default_price
  }

  function toggleService(svc: any) {
    const exists = selectedServices.find(s => s.serviceId === svc.id)
    if (exists) {
      setSelectedServices(prev => prev.filter(s => s.serviceId !== svc.id))
    } else {
      setSelectedServices(prev => [...prev, {
        serviceId: svc.id,
        name:      svc.name,
        price:     getServicePrice(svc).toString(),
        isCustom:  false,
      }])
    }
  }

  function updateServicePrice(serviceId: string, price: string) {
    setSelectedServices(prev =>
      prev.map(s => s.serviceId === serviceId ? { ...s, price } : s)
    )
  }

  function addAddon() {
    setAddons(prev => [...prev, { name: '', price: '' }])
  }

  function updateAddon(i: number, field: string, value: string) {
    setAddons(prev => prev.map((a, idx) => idx === i ? { ...a, [field]: value } : a))
  }

  function removeAddon(i: number) {
    setAddons(prev => prev.filter((_, idx) => idx !== i))
  }

  const allLineItems = [
    ...selectedServices,
    ...addons.filter(a => a.name && a.price).map(a => ({
      serviceId: null, name: a.name, price: a.price, isCustom: true,
    })),
  ]

  const isManualPayment = selectedCustomer?.payment_method === 'cash_check' ||
                          selectedCustomer?.payment_method === 'invoice'
  const jobTotal = allLineItems.reduce((s, item) => s + (parseFloat(item.price) || 0), 0)
  const surchargeAmount = calculateSurchargeCents(
    dollarsToCents(jobTotal),
    surchargeEnabled && !isManualPayment,
    surchargePercentage,
  ) / 100
  const total = jobTotal + surchargeAmount
  const cardActive = selectedCustomer?.card_status === 'active' ||
                     selectedCustomer?.card_status === 'authorized'
  const canCharge = isManualPayment || cardActive

  async function handleCharge() {
    if (!selectedCustomer) { setError('Please select a customer'); return }
    if (allLineItems.length === 0) { setError('Please select at least one service'); return }

    setCharging(true)
    setError(null)
    if (!chargeKeyRef.current) {
      chargeKeyRef.current = crypto.randomUUID()
    }

    try {
      const res = await fetch('/api/jobs/complete', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          customerId: selectedCustomer.id,
          services:   allLineItems,
          crewMember,
          notes,
          idempotencyKey: chargeKeyRef.current,
        }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Charge failed')
      setSuccess(data)
      chargeKeyRef.current = null

    } catch (err: any) {
      setError(err.message)
    } finally {
      setCharging(false)
    }
  }

  if (loading) return <div className="p-8 text-[#6B7490] text-sm">Loading...</div>

  if (success) {
    return (
      <div className="p-8 max-w-lg mx-auto">
        <div className="bg-white rounded-xl border border-[#DDE1EC] shadow-sm p-8 text-center">
          <div className="w-20 h-20 rounded-full bg-[rgba(61,191,127,0.1)] border-2 border-[#3DBF7F] flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 size={40} className="text-[#3DBF7F]" />
          </div>
          <h2 className="text-3xl font-bold text-[#0E1117] mb-2"
              style={{ fontFamily: 'Cormorant Garamond, Georgia, serif' }}>
            {isManualPayment ? 'Job Complete!' : 'Payment Sent!'}
          </h2>
          <div className="text-5xl font-bold font-mono mb-2"
               style={{ color: isManualPayment ? '#E8B84B' : '#3DBF7F' }}>
            ${success.amount}
          </div>
          <p className="text-[#6B7490] text-sm mb-6">
            {isManualPayment
              ? `Collect payment manually from ${selectedCustomer?.full_name || selectedCustomer?.name}`
              : `Charged to ${selectedCustomer?.full_name || selectedCustomer?.name}'s card on file`}
          </p>
          <div className="bg-[#F8F9FC] rounded-lg p-4 text-left mb-6">
            <div className="text-xs font-bold tracking-widest uppercase text-[#6B7490] mb-3">Services</div>
            {allLineItems.map((item, i) => (
              <div key={i} className="flex justify-between text-sm py-1.5 border-b border-[#DDE1EC] last:border-0">
                <span className="text-[#0E1117]">{item.name}</span>
                <span className="font-mono font-semibold text-[#0E1117]">${parseFloat(item.price).toFixed(2)}</span>
              </div>
            ))}
            <div className="flex justify-between text-sm pt-2 mt-1">
              <span className="font-bold text-[#0E1117]">Total</span>
              <span className="font-bold font-mono text-[#3DBF7F]">${success.amount}</span>
            </div>
          </div>
          <div className="flex gap-3">
            <button onClick={() => {
              setSuccess(null)
              setSelectedCustomer(null)
              setSelectedServices([])
              setAddons([])
              setNotes('')
              setCustomerPrices({})
            }}
              className="flex-1 py-3 border border-[#DDE1EC] text-[#6B7490] text-sm rounded-lg hover:bg-[#F8F9FC]">
              New Job
            </button>
            <Link href="/dashboard/jobs"
              className="flex-[2] py-3 bg-[#0E1117] text-white text-sm font-bold rounded-lg hover:bg-[#4F8EF7] transition-colors text-center">
              View All Jobs →
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 lg:p-8 max-w-2xl mx-auto">
      <Link href="/dashboard/jobs"
        className="flex items-center gap-2 text-[#6B7490] text-sm hover:text-[#0E1117] transition-colors mb-6">
        <ArrowLeft size={16} /> Back to Jobs
      </Link>

      <h1 className="text-2xl lg:text-3xl font-bold text-[#0E1117] tracking-tight mb-1"
          style={{ fontFamily: 'Cormorant Garamond, Georgia, serif' }}>
        Mark Job Done
      </h1>
      <p className="text-[#6B7490] text-sm mb-8">Select customer and services, then charge their card on file.</p>

      {/* Customer Select */}
      <div className="bg-white rounded-xl border border-[#DDE1EC] shadow-sm p-6 mb-4">
        <h2 className="font-semibold text-[#0E1117] mb-4">Select Customer</h2>
        {customers.length === 0 ? (
          <div className="text-center py-6">
            <p className="text-[#6B7490] text-sm mb-3">No customers yet.</p>
            <Link href="/dashboard/customers/new" className="text-[#4F8EF7] text-sm font-semibold hover:underline">
              Add a customer →
            </Link>
          </div>
        ) : (
          <div className="grid gap-2">
            {customers.map(c => {
              const hasCard = c.card_status === 'active' || c.card_status === 'authorized'
              const isManual = c.payment_method === 'cash_check' || c.payment_method === 'invoice'
              return (
                <button key={c.id} onClick={() => setSelectedCustomer(c)}
                  className={`flex items-center gap-3 px-4 py-3 rounded-lg border text-left transition-all ${
                    selectedCustomer?.id === c.id
                      ? 'border-[#4F8EF7] bg-[rgba(79,142,247,0.06)]'
                      : 'border-[#DDE1EC] hover:border-[#4F8EF7]/50'
                  }`}>
                  <div className="w-9 h-9 rounded-full bg-[rgba(79,142,247,0.1)] text-[#4F8EF7] flex items-center justify-center text-sm font-bold flex-shrink-0">
                    {(c.full_name || c.name)?.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-[#0E1117]">{c.full_name || c.name}</div>
                    <div className="text-xs text-[#6B7490]">{c.address || c.phone}</div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {hasCard && <span className="text-xs text-[#3DBF7F] font-medium">💳 Card</span>}
                    {isManual && <span className="text-xs text-[#E8B84B] font-medium">💵 Manual</span>}
                    {!hasCard && !isManual && <span className="text-xs text-[#E05252] font-medium">No card</span>}
                    {selectedCustomer?.id === c.id && <CheckCircle2 size={16} className="text-[#4F8EF7]" />}
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* Services */}
      {selectedCustomer && (
        <div className="bg-white rounded-xl border border-[#DDE1EC] shadow-sm p-6 mb-4">
          <h2 className="font-semibold text-[#0E1117] mb-1">Select Services</h2>
          {Object.keys(customerPrices).length > 0 && (
            <p className="text-xs text-[#4F8EF7] mb-4">Custom pricing applied for {selectedCustomer.full_name || selectedCustomer.name}</p>
          )}
          <div className="grid gap-2 mb-4">
            {services.map(svc => {
              const selected = selectedServices.find(s => s.serviceId === svc.id)
              const price = getServicePrice(svc)
              const hasCustomPrice = customerPrices[svc.id] !== undefined
              return (
                <div key={svc.id}
                  className={`flex items-center gap-3 px-4 py-3 rounded-lg border transition-all ${
                    selected ? 'border-[#4F8EF7] bg-[rgba(79,142,247,0.06)]' : 'border-[#DDE1EC]'
                  }`}>
                  <button onClick={() => toggleService(svc)} className="flex items-center gap-3 flex-1 text-left">
                    <span className="text-xl">{svc.emoji}</span>
                    <div>
                      <span className="text-sm font-medium text-[#0E1117]">{svc.name}</span>
                      {hasCustomPrice && <span className="ml-2 text-xs text-[#4F8EF7]">custom</span>}
                    </div>
                  </button>
                  {selected ? (
                    <div className="flex items-center gap-1">
                      <span className="text-[#6B7490] text-sm">$</span>
                      <input
                        type="number"
                        value={selected.price}
                        onChange={e => updateServicePrice(svc.id, e.target.value)}
                        className="w-20 px-2 py-1 border border-[#DDE1EC] rounded text-sm text-right font-mono text-[#0E1117] outline-none focus:border-[#4F8EF7] bg-white"
                        onClick={e => e.stopPropagation()}
                      />
                    </div>
                  ) : (
                    <span className="text-sm text-[#6B7490] font-mono">${price.toFixed(2)}</span>
                  )}
                  <button onClick={() => toggleService(svc)}
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-all ${
                      selected ? 'bg-[#4F8EF7] border-[#4F8EF7] text-white' : 'border-[#DDE1EC]'
                    }`}>
                    {selected && <span className="text-xs">✓</span>}
                  </button>
                </div>
              )
            })}
          </div>

          {addons.map((addon, i) => (
            <div key={i} className="flex items-center gap-2 mb-2">
              <input type="text" value={addon.name} onChange={e => updateAddon(i, 'name', e.target.value)}
                placeholder="Custom item name"
                className="flex-1 px-3 py-2 border border-[#DDE1EC] rounded-lg text-sm text-[#0E1117] placeholder-[#9BA3B8] outline-none focus:border-[#4F8EF7] bg-white" />
              <div className="flex items-center gap-1">
                <span className="text-[#6B7490] text-sm">$</span>
                <input type="number" value={addon.price} onChange={e => updateAddon(i, 'price', e.target.value)}
                  placeholder="0"
                  className="w-20 px-3 py-2 border border-[#DDE1EC] rounded-lg text-sm text-right font-mono text-[#0E1117] placeholder-[#9BA3B8] outline-none focus:border-[#4F8EF7] bg-white" />
              </div>
              <button onClick={() => removeAddon(i)} className="text-[#6B7490] hover:text-[#E05252]">
                <Trash2 size={15} />
              </button>
            </div>
          ))}

          <button onClick={addAddon} className="flex items-center gap-2 text-sm text-[#4F8EF7] hover:underline mt-2">
            <Plus size={14} /> Add custom line item
          </button>
        </div>
      )}

      {/* Crew + Notes */}
      {selectedCustomer && (
        <div className="bg-white rounded-xl border border-[#DDE1EC] shadow-sm p-6 mb-4">
          <h2 className="font-semibold text-[#0E1117] mb-4">Job Details</h2>
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold tracking-widest uppercase text-[#6B7490] mb-2">Crew Member</label>
              <input type="text" value={crewMember} onChange={e => setCrewMember(e.target.value)}
                placeholder="Who completed this job?"
                className="w-full px-4 py-3 border border-[#DDE1EC] rounded-lg text-sm text-[#0E1117] placeholder-[#9BA3B8] outline-none focus:border-[#4F8EF7] bg-white" />
            </div>
            <div>
              <label className="block text-xs font-bold tracking-widest uppercase text-[#6B7490] mb-2">Notes (optional)</label>
              <textarea value={notes} onChange={e => setNotes(e.target.value)}
                placeholder="Any notes about this job..."
                rows={2}
                className="w-full px-4 py-3 border border-[#DDE1EC] rounded-lg text-sm text-[#0E1117] placeholder-[#9BA3B8] outline-none focus:border-[#4F8EF7] bg-white resize-none" />
            </div>
          </div>
        </div>
      )}

      {/* Total + Charge */}
      {selectedCustomer && (
        <div className="bg-white rounded-xl border border-[#DDE1EC] shadow-sm p-6">
          {surchargeAmount > 0 && (
            <div className="flex items-center justify-between mb-2 text-sm">
              <span className="text-[#6B7490]">Job total</span>
              <span className="font-mono text-[#0E1117]">${jobTotal.toFixed(2)}</span>
            </div>
          )}
          {surchargeAmount > 0 && (
            <div className="flex items-center justify-between mb-2 text-sm">
              <span className="text-[#6B7490]">Card surcharge ({surchargePercentage}%)</span>
              <span className="font-mono text-[#0E1117]">${surchargeAmount.toFixed(2)}</span>
            </div>
          )}
          <div className="flex items-center justify-between mb-4">
            <span className="text-[#6B7490] text-sm font-medium">Total to Charge</span>
            <span className="text-3xl font-bold text-[#0E1117] font-mono">${total.toFixed(2)}</span>
          </div>

          {!canCharge && (
            <div className="px-4 py-3 bg-[rgba(232,160,32,0.1)] border border-[rgba(232,160,32,0.2)] rounded-lg text-sm text-[#E8A020] mb-4">
              ⚠️ This customer has no card on file. Send them an authorization link from the customer page first.
            </div>
          )}

          {error && (
            <div className="px-4 py-3 bg-[rgba(224,82,82,0.1)] border border-[rgba(224,82,82,0.2)] rounded-lg text-sm text-[#E05252] mb-4">
              {error}
            </div>
          )}

          <button
            onClick={handleCharge}
            disabled={charging || total === 0 || !canCharge}
            className={`w-full py-4 text-white font-bold text-base rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed tracking-wide ${
              isManualPayment ? 'bg-[#E8B84B] hover:bg-yellow-500' : 'bg-[#3DBF7F] hover:bg-green-500'
            }`}>
            {charging ? 'Processing...' : isManualPayment
              ? `✓ Mark Complete — $${total.toFixed(2)}`
              : `💳 Charge $${total.toFixed(2)}`}
          </button>
          <p className="text-xs text-[#6B7490] text-center mt-3">
            {isManualPayment
              ? 'Job will be marked complete. Collect payment manually.'
              : 'Card will be charged immediately. Customer receives a receipt.'}
          </p>
        </div>
      )}
    </div>
  )
}