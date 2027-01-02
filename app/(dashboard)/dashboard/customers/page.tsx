'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { customerCardLabel } from '@/lib/customer-contact'

export default function CustomersPage() {
  const supabase = createClient()
  const [customers, setCustomers] = useState<any[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [showImport, setShowImport] = useState(false)
  const [csvText, setCsvText] = useState('')
  const [importMessage, setImportMessage] = useState<string | null>(null)

  async function load() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { data: member } = await supabase.from('team_members').select('service_companies(id)').eq('user_id', user.id).single()
    const bizId = (member?.service_companies as any)?.id
    const { data } = await supabase.from('customers').select('id, full_name, name, phone, email, card_status, card_link_sent_at, payment_method').eq('business_id', bizId).order('full_name')
    setCustomers(data || [])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  async function importCsv() {
    const lines = csvText.trim().split('\n').filter(Boolean)
    if (lines.length < 2) {
      setImportMessage('Paste a header row and at least one customer.')
      return
    }
    const rows = lines.slice(1).map((line) => {
      const [full_name, phone, email, address] = line.split(',').map((part) => part.trim())
      return { full_name, phone, email, address }
    }).filter((row) => row.full_name)
    const res = await fetch('/api/customers/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows }),
    })
    const data = await res.json()
    setImportMessage(res.ok ? `Imported ${data.imported || 0}.` : data.error || 'Import failed.')
    if (res.ok) load()
  }

  const filtered = customers.filter((customer) => {
    const q = search.toLowerCase()
    return !q || `${customer.full_name || customer.name || ''} ${customer.phone || ''} ${customer.email || ''}`.toLowerCase().includes(q)
  })

  if (loading) return <div className="sv-page sv-muted">Loading…</div>

  return (
    <div className="sv-page space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="sv-title">Customers</h1>
        <Link href="/dashboard/customers/new" className="sv-btn sv-btn-primary">Add customer</Link>
      </div>
      <input className="sv-input" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
      <button className="text-sm underline" onClick={() => setShowImport((value) => !value)}>Import a list</button>
      {showImport && (
        <div className="sv-card space-y-3">
          <label className="block text-sm">Paste name, phone, email, address
            <textarea className="sv-input mt-1 min-h-28 py-3" value={csvText} onChange={(e) => setCsvText(e.target.value)} />
          </label>
          <button className="sv-btn sv-btn-secondary w-full" onClick={importCsv}>Import</button>
          {importMessage && <p>{importMessage}</p>}
        </div>
      )}
      {filtered.length === 0 ? <p className="sv-empty">No customers yet.</p> : (
        <div className="sv-card">
          {filtered.map((customer) => (
            <Link key={customer.id} href={`/dashboard/customers/${customer.id}`} className="flex justify-between py-3 border-b border-[var(--line)] last:border-0">
              <span className="font-semibold">{customer.full_name || customer.name}</span>
              <span className="sv-muted text-sm">{customerCardLabel(customer)}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
