'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import JoinLinkShare from '@/components/ui/JoinLinkShare'

export default function TeamPage() {
  const supabase = createClient()
  const [members, setMembers] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [businessId, setBusinessId] = useState('')
  const [currentRole, setCurrentRole] = useState('owner')
  const [form, setForm] = useState({ name: '', email: '', phone: '', role: 'tech' })
  const [inviteLink, setInviteLink] = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: member } = await supabase.from('team_members').select('role, service_companies(id)').eq('user_id', user.id).single()
      if (!member) return
      const bizId = (member.service_companies as any).id
      setBusinessId(bizId)
      setCurrentRole(member.role)
      const { data } = await supabase.from('team_members').select('*').eq('business_id', bizId).order('created_at')
      setMembers(data || [])
      setLoading(false)
    }
    load()
  }, [])

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const res = await fetch('/api/team/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ full_name: form.name, email: form.email, phone: form.phone, role: form.role, businessId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not make a join link.')
      setMembers((prev) => [...prev, data.member])
      setForm({ name: '', email: '', phone: '', role: 'tech' })
      setInviteLink(data.inviteLink || null)
      setShowForm(false)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <div className="sv-page sv-muted">Loading…</div>

  return (
    <div className="sv-page space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="sv-title">Team</h1>
        {(currentRole === 'owner' || currentRole === 'manager') && (
          <button className="sv-btn sv-btn-primary" onClick={() => setShowForm(true)}>Invite</button>
        )}
      </div>
      {inviteLink && <JoinLinkShare url={inviteLink} />}
      <div className="sv-card">
        {members.map((member) => (
          <div key={member.id} className="py-3 border-b border-[var(--line)] last:border-0">
            <p className="font-semibold">{member.full_name}</p>
            <p className="sv-muted text-sm">{member.role === 'tech' ? 'Crew' : member.role}{member.active ? '' : ' · Invite pending'}</p>
            {member.phone && <p className="text-sm">{member.phone}</p>}
            {member.email && <p className="text-sm">{member.email}</p>}
          </div>
        ))}
      </div>
      {showForm && (
        <form onSubmit={handleInvite} className="sv-card space-y-3">
          <h2 className="font-semibold">Invite someone</h2>
          <label className="block text-sm">Name<input className="sv-input mt-1" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
          <label className="block text-sm">Phone<input className="sv-input mt-1" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
          <label className="block text-sm">Email<input className="sv-input mt-1" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          <label className="block text-sm">Role
            <select className="sv-input mt-1" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="tech">Crew</option>
              <option value="manager">Manager</option>
            </select>
          </label>
          {error && <p className="sv-error">{error}</p>}
          <button className="sv-btn sv-btn-primary w-full" disabled={saving}>{saving ? 'Saving…' : 'Make join link'}</button>
        </form>
      )}
    </div>
  )
}
