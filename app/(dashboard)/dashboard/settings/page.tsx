'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Plus, Trash2, TrendingUp, Save, CheckCircle2 } from 'lucide-react'
import PartnerHelp from '@/components/ui/PartnerHelp'

const UNITS = ['visit', 'job', 'hour', 'event', 'sq ft']
const EMOJIS = ['🔧','⚙️','🌿','✂️','🌾','🍂','🌱','🪵','🌳','🧹','✨','📦','🪟','🏢','🚿','💧','🚽','❄️','🔥','🌬️','⚡','🐛','🚨','⭐']

export default function SettingsPage() {
  const supabase = createClient()
  const [services, setServices]     = useState<any[]>([])
  const [loading, setLoading]       = useState(true)
  const [saving, setSaving]         = useState(false)
  const [businessId, setBusinessId] = useState('')
  const [bizName, setBizName]       = useState('')
  const [logoUrl, setLogoUrl]       = useState<string | null>(null)
  const [companyName, setCompanyName] = useState('')
  const [uploadingLogo, setUploadingLogo] = useState(false)
  const [success, setSuccess]       = useState<string | null>(null)
  const [showBulk, setShowBulk]     = useState(false)
  const [bulkType, setBulkType]     = useState<'pct' | 'flat'>('pct')
  const [bulkValue, setBulkValue]   = useState('')
  const [bulkScope, setBulkScope]   = useState<'all' | 'defaults'>('all')
  const [googleReviewUrl, setGoogleReviewUrl] = useState('')
  const [reviewRequestsEnabled, setReviewRequestsEnabled] = useState(false)
  const [proActive, setProActive] = useState(false)
  const [paymentNotice, setPaymentNotice] = useState('daily')
  const [timeZone, setTimeZone] = useState('America/New_York')

  const [roleNameOwner, setRoleNameOwner]     = useState('Owner')
  const [roleNameManager, setRoleNameManager] = useState('Manager')
  const [roleNameTech, setRoleNameTech]       = useState('Field Tech')

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase
        .from('team_members')
        .select('service_companies(id, name, company_name, logo_url, role_name_owner, role_name_manager, role_name_tech, payment_notice, timezone)')
        .eq('user_id', user.id)
        .single()
      if (!member) return
      const biz = member.service_companies as any
      setBusinessId(biz.id)
      setBizName(biz.name)
      setCompanyName(biz.company_name || biz.name)
      setLogoUrl(biz.logo_url)
      setRoleNameOwner(biz.role_name_owner || 'Owner')
      setRoleNameManager(biz.role_name_manager || 'Manager')
      setRoleNameTech(biz.role_name_tech || 'Field Tech')
      setPaymentNotice(biz.payment_notice || 'daily')
      setTimeZone(biz.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone)
      const { data } = await supabase.from('services').select('*').eq('business_id', biz.id).order('sort_order')
      setServices(data || [])
      try {
        const statusRes = await fetch('/api/billing/status')
        if (statusRes.ok) {
          const status = await statusRes.json()
          setProActive(Boolean(status.proActive))
          setGoogleReviewUrl(status.googleReviewUrl || '')
          setReviewRequestsEnabled(Boolean(status.reviewRequestsEnabled))
        }
      } catch {}
      setLoading(false)
    }
    load()
  }, [])

  function flash(msg: string) {
    setSuccess(msg)
    setTimeout(() => setSuccess(null), 3000)
  }

  async function saveServices() {
    setSaving(true)
    try {
      for (const svc of services) {
        if (svc.id.startsWith('new_')) {
          await supabase.from('services').insert({ business_id: businessId, name: svc.name, emoji: svc.emoji, unit: svc.unit, default_price: svc.default_price, active: svc.active, sort_order: svc.sort_order })
        } else {
          await supabase.from('services').update({ name: svc.name, emoji: svc.emoji, unit: svc.unit, default_price: svc.default_price, active: svc.active, sort_order: svc.sort_order }).eq('id', svc.id)
        }
      }
      flash('Services saved')
    } finally { setSaving(false) }
  }

  async function deleteService(id: string) {
    if (id.startsWith('new_')) { setServices(prev => prev.filter(s => s.id !== id)); return }
    await supabase.from('services').delete().eq('id', id)
    setServices(prev => prev.filter(s => s.id !== id))
  }

  function addService() {
    setServices(prev => [...prev, { id: `new_${Date.now()}`, business_id: businessId, name: '', emoji: '🔧', unit: 'visit', default_price: 0, active: true, sort_order: prev.length }])
  }

  function updateService(id: string, field: string, value: any) {
    setServices(prev => prev.map(s => s.id === id ? { ...s, [field]: value } : s))
  }

  function moveService(index: number, direction: 'up' | 'down') {
    const newServices = [...services]
    const swapIndex = direction === 'up' ? index - 1 : index + 1
    if (swapIndex < 0 || swapIndex >= newServices.length) return
    ;[newServices[index], newServices[swapIndex]] = [newServices[swapIndex], newServices[index]]
    newServices.forEach((s, i) => s.sort_order = i)
    setServices(newServices)
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingLogo(true)
    try {
      const fileExt = file.name.split('.').pop()
      const fileName = `${businessId}_${Date.now()}.${fileExt}`
      const { error } = await supabase.storage.from('company-logos').upload(fileName, file)
      if (error) throw error
      const { data: { publicUrl } } = supabase.storage.from('company-logos').getPublicUrl(fileName)
      await supabase.from('service_companies').update({ logo_url: publicUrl }).eq('id', businessId)
      setLogoUrl(publicUrl)
      flash('Logo uploaded')
    } catch (err: any) {
      alert('Upload failed: ' + err.message)
    } finally { setUploadingLogo(false) }
  }

  async function saveBranding() {
    setSaving(true)
    try {
      await supabase.from('service_companies').update({ company_name: companyName }).eq('id', businessId)
      flash('Branding saved')
    } finally { setSaving(false) }
  }

  async function saveReviewSettings() {
    setSaving(true)
    try {
      const res = await fetch('/api/settings/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ googleReviewUrl, enabled: reviewRequestsEnabled }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not save review settings')
      flash('Review settings saved')
    } catch (err: any) {
      alert(err.message)
    } finally { setSaving(false) }
  }

  async function saveRoleNames() {
    setSaving(true)
    try {
      await supabase.from('service_companies').update({ role_name_owner: roleNameOwner || 'Owner', role_name_manager: roleNameManager || 'Manager', role_name_tech: roleNameTech || 'Field Tech' }).eq('id', businessId)
      flash('Role names saved')
    } finally { setSaving(false) }
  }

  async function handleBulkPrice() {
    if (!bulkValue || parseFloat(bulkValue) === 0) return
    setSaving(true)
    try {
      const res = await fetch('/api/services/bulk-price', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ businessId, type: bulkType, value: parseFloat(bulkValue), scope: bulkScope }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      const { data: updated } = await supabase.from('services').select('*').eq('business_id', businessId).order('sort_order')
      setServices(updated || [])
      setShowBulk(false)
      setBulkValue('')
      flash(data.message || 'Prices updated')
    } finally { setSaving(false) }
  }

  if (loading) return <div className="p-8 text-[#6B7490] text-sm">Loading settings...</div>

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--foreground)]" >Settings</h1>
          <p className="text-sm mt-1 text-[#6B7490]">{bizName}</p>
        </div>
      </div>

      {success && (
        <div className="mb-6 flex items-center gap-2 px-4 py-3 rounded-xl text-sm text-[#3DBF7F] font-medium bg-[rgba(61,191,127,0.1)] border border-[rgba(61,191,127,0.2)]">
          <CheckCircle2 size={16} /> {success}
        </div>
      )}

      {/* Branding */}
      <div className="bg-white rounded-xl border border-[var(--line)] shadow-sm mb-6">
        <div className="px-6 py-4 border-b border-[var(--line)]">
          <h2 className="font-semibold text-[var(--foreground)]">Branding</h2>
          <p className="text-xs text-[#6B7490] mt-0.5">Customize your company's appearance</p>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-bold tracking-widest uppercase text-[#6B7490] mb-2">Company Name</label>
            <input type="text" value={companyName} onChange={e => setCompanyName(e.target.value)}
              className="w-full px-4 py-3 border border-[var(--line)] rounded-lg text-sm text-[var(--foreground)] placeholder-[#9BA3B8] outline-none focus:border-[#4F8EF7] bg-white" />
          </div>
          <div>
            <label className="block text-xs font-bold tracking-widest uppercase text-[#6B7490] mb-2">Logo</label>
            {logoUrl && <div className="mb-3"><img src={logoUrl} alt="Company logo" className="h-16 w-16 rounded-lg object-cover border border-[var(--line)]" /></div>}
            <input type="file" accept="image/*" onChange={handleLogoUpload} disabled={uploadingLogo}
              className="sv-input mt-1" />
            {uploadingLogo && <p className="text-xs text-[#6B7490] mt-1">Uploading...</p>}
          </div>
          <button onClick={saveBranding} disabled={saving}
            className="sv-btn sv-btn-primary w-full">
            {saving ? 'Saving...' : 'Save branding'}
          </button>
        </div>
      </div>

      {/* Role Names */}
      <div className="bg-white rounded-xl border border-[var(--line)] shadow-sm mb-6">
        <div className="px-6 py-4 border-b border-[var(--line)]">
          <h2 className="font-semibold text-[var(--foreground)]">Team Role Names</h2>
          <p className="text-xs text-[#6B7490] mt-0.5">Customize what each role is called in your business</p>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold tracking-widest uppercase text-[#6B7490] mb-2">Owner Role</label>
              <input type="text" value={roleNameOwner} onChange={e => setRoleNameOwner(e.target.value)} placeholder="Owner"
                className="w-full px-4 py-3 border border-[var(--line)] rounded-lg text-sm text-[var(--foreground)] placeholder-[#9BA3B8] outline-none focus:border-[#4F8EF7] bg-white" />
              <p className="text-xs text-[#6B7490] mt-1">e.g. Boss, Director, Principal</p>
            </div>
            <div>
              <label className="block text-xs font-bold tracking-widest uppercase text-[#6B7490] mb-2">Manager Role</label>
              <input type="text" value={roleNameManager} onChange={e => setRoleNameManager(e.target.value)} placeholder="Manager"
                className="w-full px-4 py-3 border border-[var(--line)] rounded-lg text-sm text-[var(--foreground)] placeholder-[#9BA3B8] outline-none focus:border-[#4F8EF7] bg-white" />
              <p className="text-xs text-[#6B7490] mt-1">e.g. Foreman, Supervisor, Lead</p>
            </div>
            <div>
              <label className="block text-xs font-bold tracking-widest uppercase text-[#6B7490] mb-2">Field Tech Role</label>
              <input type="text" value={roleNameTech} onChange={e => setRoleNameTech(e.target.value)} placeholder="Field Tech"
                className="w-full px-4 py-3 border border-[var(--line)] rounded-lg text-sm text-[var(--foreground)] placeholder-[#9BA3B8] outline-none focus:border-[#4F8EF7] bg-white" />
              <p className="text-xs text-[#6B7490] mt-1">e.g. Crew, Technician, Installer</p>
            </div>
          </div>
          <button onClick={saveRoleNames} disabled={saving}
            className="w-full py-3 bg-[var(--foreground)] text-white font-bold text-sm rounded-lg hover:bg-[#4F8EF7] transition-colors disabled:opacity-50">
            {saving ? 'Saving...' : 'Save Role Names'}
          </button>
        </div>
      </div>

      <div className="sv-card space-y-3 mb-6">
        <h2 className="font-semibold">Timezone</h2>
        <p className="sv-muted text-sm">Receipts, today, and reports use this timezone.</p>
        <label className="block text-sm">Business timezone
          <select className="sv-input mt-1" value={timeZone} onChange={(e) => setTimeZone(e.target.value)}>
            {['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Phoenix', 'Pacific/Honolulu'].map((zone) => (
              <option key={zone} value={zone}>{zone.replace('_', ' ')}</option>
            ))}
          </select>
        </label>
        <button className="sv-btn sv-btn-primary" onClick={async () => {
          await fetch('/api/timezone', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ timeZone, force: true }) })
          flash('Timezone saved')
        }}>Save timezone</button>
      </div>

      {/* Payment Settings */}
      <div className="bg-white rounded-xl border border-[var(--line)] shadow-sm mb-6">
        <div className="px-6 py-4 border-b border-[var(--line)]">
          <h2 className="font-semibold text-[var(--foreground)]">Payment Settings</h2>
          <p className="text-xs text-[#6B7490] mt-0.5">Card processing is absorbed by the business.</p>
        </div>
        <div className="p-6 space-y-4">
          <div className="rounded-lg border border-[var(--line)] bg-[#F8F9FC] px-4 py-3">
            <p className="text-sm font-medium text-[var(--foreground)]">Card surcharge — coming soon</p>
            <p className="text-sm text-[#6B7490] mt-1">Surcharging is off for every business. Customers are charged the job total, and your business absorbs the 3.5% + $0.30 card fee.</p>
          </div>
          <label className="block text-sm font-medium">Payment emails
            <select className="sv-input mt-1" value={paymentNotice} onChange={(e) => setPaymentNotice(e.target.value)}>
              <option value="every">Email me after every payment</option>
              <option value="daily">One daily summary</option>
              <option value="off">Off</option>
            </select>
          </label>
          <button className="sv-btn sv-btn-secondary" onClick={async () => {
            await supabase.from('service_companies').update({ payment_notice: paymentNotice }).eq('id', businessId)
            flash('Payment emails saved')
          }}>Save payment emails</button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-[var(--line)] shadow-sm mb-6">
        <div className="px-6 py-4 border-b border-[var(--line)]">
          <h2 className="font-semibold text-[var(--foreground)]">Google review requests</h2>
          <p className="text-xs text-[#6B7490] mt-0.5">Pro feature. After a successful charge, Servaia can email the customer your review link.</p>
        </div>
        <div className="p-6 space-y-4">
          {!proActive ? (
            <p className="text-sm text-[#6B7490]">Upgrade to Servaia Pro to send automatic review requests.</p>
          ) : (
            <>
              <input type="url" value={googleReviewUrl} onChange={e => setGoogleReviewUrl(e.target.value)}
                placeholder="https://g.page/r/..."
                className="w-full px-4 py-3 border border-[var(--line)] rounded-lg text-sm" />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={reviewRequestsEnabled} onChange={e => setReviewRequestsEnabled(e.target.checked)} />
                Send a review request after each successful charge
              </label>
              <button onClick={saveReviewSettings} disabled={saving}
                className="w-full py-3 bg-[var(--foreground)] text-white font-bold text-sm rounded-lg disabled:opacity-50">
                Save review settings
              </button>
            </>
          )}
        </div>
      </div>

      {/* Service Menu */}
      <div className="bg-white rounded-xl border border-[var(--line)] shadow-sm mb-6">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--line)]">
          <div>
            <h2 className="font-semibold text-[var(--foreground)]">Service Menu & Default Prices</h2>
            <p className="text-xs text-[#6B7490] mt-0.5">Override per customer anytime</p>
          </div>
          <div className="flex gap-2">
            <a href="/dashboard/settings/raise-prices"
              className="flex items-center gap-1.5 px-3 py-2 border border-[var(--line)] text-[#6B7490] text-xs font-semibold rounded-lg hover:bg-[#F8F9FC]">
              Raise prices
            </a>
            <button onClick={addService}
              className="flex items-center gap-1.5 px-3 py-2 bg-[#F8F9FC] border border-[var(--line)] text-[var(--foreground)] text-xs font-semibold rounded-lg hover:bg-[var(--line)]">
              <Plus size={13} /> Add Service
            </button>
          </div>
        </div>

        <div className="divide-y divide-[var(--line)]">
          {services.map((svc, index) => (
            <div key={svc.id} className="flex items-center gap-3 px-6 py-3">
              {/* Reorder buttons */}
              <div className="flex flex-col gap-0.5 flex-shrink-0">
                <button onClick={() => moveService(index, 'up')} disabled={index === 0}
                  className="w-5 h-4 flex items-center justify-center text-[#9BA3B8] hover:text-[var(--foreground)] disabled:opacity-20 disabled:cursor-not-allowed text-xs leading-none">
                  ▲
                </button>
                <button onClick={() => moveService(index, 'down')} disabled={index === services.length - 1}
                  className="w-5 h-4 flex items-center justify-center text-[#9BA3B8] hover:text-[var(--foreground)] disabled:opacity-20 disabled:cursor-not-allowed text-xs leading-none">
                  ▼
                </button>
              </div>
              <select value={svc.emoji} onChange={e => updateService(svc.id, 'emoji', e.target.value)}
                className="w-12 text-xl bg-white border border-[var(--line)] rounded-lg text-center outline-none focus:border-[#4F8EF7] py-1.5 cursor-pointer">
                {EMOJIS.map(em => <option key={em} value={em}>{em}</option>)}
              </select>
              <input type="text" value={svc.name} onChange={e => updateService(svc.id, 'name', e.target.value)} placeholder="Service name"
                className="flex-1 px-3 py-2 border border-[var(--line)] rounded-lg text-sm text-[var(--foreground)] placeholder-[#9BA3B8] outline-none focus:border-[#4F8EF7] bg-white" />
              <div className="flex items-center gap-1">
                <span className="text-[#6B7490] text-sm">$</span>
                <input type="number" value={svc.default_price} onChange={e => updateService(svc.id, 'default_price', parseFloat(e.target.value) || 0)}
                  className="w-20 px-3 py-2 border border-[var(--line)] rounded-lg text-sm text-right text-[var(--foreground)] outline-none focus:border-[#4F8EF7] bg-white font-mono" />
              </div>
              <select value={svc.unit} onChange={e => updateService(svc.id, 'unit', e.target.value)}
                className="px-3 py-2 border border-[var(--line)] rounded-lg text-sm text-[var(--foreground)] outline-none focus:border-[#4F8EF7] bg-white appearance-none">
                {UNITS.map(u => <option key={u} value={u}>/{u}</option>)}
              </select>
              <button onClick={() => updateService(svc.id, 'active', !svc.active)}
                className={`w-8 h-4 rounded-full transition-colors flex-shrink-0 ${svc.active ? 'bg-[#3DBF7F]' : 'bg-[var(--line)]'}`} />
              <button onClick={() => deleteService(svc.id)} className="text-[#6B7490] hover:text-[#E05252] transition-colors flex-shrink-0">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>

        <div className="px-6 py-4 border-t border-[var(--line)]">
          <button onClick={saveServices} disabled={saving}
            className="flex items-center gap-2 px-4 py-2.5 bg-[var(--foreground)] text-white text-sm font-semibold rounded-lg hover:bg-[#4F8EF7] transition-colors disabled:opacity-50">
            <Save size={15} /> {saving ? 'Saving...' : 'Save Service Menu'}
          </button>
        </div>
      </div>

      {/* Bulk Price Modal */}
      {showBulk && (
        <div className="fixed inset-0 bg-[var(--foreground)]/60 backdrop-blur-sm flex items-center justify-center z-50 px-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-2xl">
            <h3 className="text-xl font-bold text-[var(--foreground)] mb-1" >
              Change All Prices
            </h3>
            <p className="text-sm text-[#6B7490] mb-5">Raise or lower all default prices at once. Use a negative number to decrease.</p>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold tracking-widest uppercase text-[#6B7490] mb-2">Change Type</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['pct', 'flat'] as const).map(t => (
                    <button key={t} type="button" onClick={() => setBulkType(t)}
                      className={`py-2.5 rounded-lg text-sm font-semibold border transition-all ${bulkType === t ? 'border-[#4F8EF7] bg-[rgba(79,142,247,0.1)] text-[#4F8EF7]' : 'border-[var(--line)] text-[#6B7490]'}`}>
                      {t === 'pct' ? '% Percentage' : '$ Flat Amount'}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold tracking-widest uppercase text-[#6B7490] mb-2">
                  {bulkType === 'pct' ? 'Percentage (e.g. 10 for +10%, -10 for -10%)' : 'Dollar amount (e.g. 5 for +$5, -5 for -$5)'}
                </label>
                <input type="number" value={bulkValue} onChange={e => setBulkValue(e.target.value)}
                  placeholder={bulkType === 'pct' ? 'e.g. 10 or -10' : 'e.g. 5 or -5'}
                  className="w-full px-4 py-3 border border-[var(--line)] rounded-lg text-sm text-[var(--foreground)] placeholder-[#9BA3B8] outline-none focus:border-[#4F8EF7] bg-white" />
              </div>
              <div>
                <label className="block text-xs font-bold tracking-widest uppercase text-[#6B7490] mb-2">Apply To</label>
                <div className="grid grid-cols-2 gap-2">
                  {([['all', 'Everyone'], ['defaults', 'Defaults only']] as const).map(([val, label]) => (
                    <button key={val} type="button" onClick={() => setBulkScope(val as any)}
                      className={`py-2.5 rounded-lg text-sm font-semibold border transition-all ${bulkScope === val ? 'border-[#4F8EF7] bg-[rgba(79,142,247,0.1)] text-[#4F8EF7]' : 'border-[var(--line)] text-[#6B7490]'}`}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex gap-3 pt-1">
                <button onClick={() => setShowBulk(false)}
                  className="flex-1 py-3 border border-[var(--line)] text-[#6B7490] text-sm rounded-lg hover:bg-[#F8F9FC]">
                  Cancel
                </button>
                <button onClick={handleBulkPrice} disabled={saving || !bulkValue}
                  className="flex-[2] py-3 bg-[var(--foreground)] text-white font-bold text-sm rounded-lg hover:bg-[#4F8EF7] transition-colors disabled:opacity-50">
                  {saving ? 'Updating...' : 'Apply Changes'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <div className="mt-6">
        <PartnerHelp />
      </div>
    </div>
  )
}