'use client'

import { useState } from 'react'

export default function RaisePricesPage() {
  const [kind, setKind] = useState<'percent' | 'dollars'>('percent')
  const [value, setValue] = useState('5')
  const [rounding, setRounding] = useState('exact')
  const [scope, setScope] = useState('both')
  const [includeRecurring, setIncludeRecurring] = useState(false)
  const [preview, setPreview] = useState<any[] | null>(null)
  const [batchId, setBatchId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [requestId] = useState(() => crypto.randomUUID())

  async function run(previewOnly: boolean) {
    setError(null)
    const res = await fetch('/api/prices/raise', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, value: Number(value), rounding, scope, includeRecurring, previewOnly, requestId }),
    })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'Could not raise prices.')
      return
    }
    setPreview(data.preview || [])
    if (data.batchId) setBatchId(data.batchId)
  }

  async function undo() {
    if (!batchId) return
    const res = await fetch('/api/prices/raise/undo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ batchId }),
    })
    const data = await res.json()
    if (!res.ok) setError(data.error || 'Could not undo.')
  }

  return (
    <div className="sv-page space-y-4">
      <h1 className="sv-title">Raise prices</h1>
      <div className="sv-card space-y-3">
        <div className="flex gap-2">
          <button className={`sv-btn ${kind === 'percent' ? 'sv-btn-primary' : 'sv-btn-secondary'}`} onClick={() => setKind('percent')}>Percent</button>
          <button className={`sv-btn ${kind === 'dollars' ? 'sv-btn-primary' : 'sv-btn-secondary'}`} onClick={() => setKind('dollars')}>Dollars</button>
        </div>
        <input className="sv-input" value={value} onChange={(e) => setValue(e.target.value)} />
        <select className="sv-input" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="both">Default and customer prices</option>
          <option value="defaults">Default prices</option>
          <option value="customers">Customer prices</option>
        </select>
        <select className="sv-input" value={rounding} onChange={(e) => setRounding(e.target.value)}>
          <option value="exact">Exact</option>
          <option value="nearest_dollar">Nearest $1</option>
          <option value="nearest_five">Nearest $5</option>
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={includeRecurring} onChange={(e) => setIncludeRecurring(e.target.checked)} />
          Include active repeat plans
        </label>
        {includeRecurring && <p className="text-sm">Tell those customers before the next charge. Servaia will not send that note for you.</p>}
        <button className="sv-btn sv-btn-secondary w-full" onClick={() => run(true)}>Preview</button>
        {preview && (
          <div className="space-y-2">
            {preview.map((line) => (
              <div key={line.key} className="flex justify-between text-sm">
                <span>{line.label}</span>
                <span>${line.oldPrice.toFixed(2)} → ${line.newPrice.toFixed(2)}</span>
              </div>
            ))}
            <button className="sv-btn sv-btn-primary w-full" onClick={() => run(false)}>Confirm raise</button>
          </div>
        )}
        {batchId && <button className="sv-btn sv-btn-secondary w-full" onClick={undo}>Undo this raise</button>}
        {error && <p className="sv-error">{error}</p>}
      </div>
    </div>
  )
}
