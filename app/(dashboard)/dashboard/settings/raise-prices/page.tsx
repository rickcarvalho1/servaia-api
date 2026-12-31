'use client'

import { useMemo, useState } from 'react'

export default function RaisePricesPage() {
  const [kind, setKind] = useState<'percent' | 'dollars'>('percent')
  const [value, setValue] = useState('5')
  const [rounding, setRounding] = useState('exact')
  const [scope, setScope] = useState('both')
  const [includeRecurring, setIncludeRecurring] = useState(false)
  const [preview, setPreview] = useState<any[] | null>(null)
  const [batchId, setBatchId] = useState<string | null>(null)
  const [result, setResult] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [requestId] = useState(() => crypto.randomUUID())

  const grouped = useMemo(() => {
    const map = new Map<string, any[]>()
    for (const line of preview || []) {
      const service = line.kind === 'customer' ? String(line.label).split(' · ')[1] || 'Service' : line.label
      if (!map.has(service)) map.set(service, [])
      map.get(service)!.push(line)
    }
    return [...map.entries()]
  }, [preview])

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
    if (data.batchId) {
      setBatchId(data.batchId)
      setResult(`${(data.preview || []).length} prices changed.`)
    }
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
    else setResult('Price raise undone.')
  }

  return (
    <div className="sv-page space-y-4">
      <h1 className="sv-title">Raise prices</h1>
      <div className="sv-card space-y-3">
        <fieldset>
          <legend className="text-sm font-semibold">Raise by</legend>
          <div className="flex gap-2 mt-2">
            <button type="button" className={`sv-btn ${kind === 'percent' ? 'sv-btn-primary' : 'sv-btn-secondary'}`} onClick={() => setKind('percent')}>Percent</button>
            <button type="button" className={`sv-btn ${kind === 'dollars' ? 'sv-btn-primary' : 'sv-btn-secondary'}`} onClick={() => setKind('dollars')}>Dollars</button>
          </div>
        </fieldset>
        <label className="block text-sm">Amount
          <input className="sv-input mt-1" value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        <label className="block text-sm">Which prices
          <select className="sv-input mt-1" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="both">Default and customer prices</option>
            <option value="defaults">Default prices</option>
            <option value="customers">Customer prices</option>
          </select>
        </label>
        <label className="block text-sm">Rounding
          <select className="sv-input mt-1" value={rounding} onChange={(e) => setRounding(e.target.value)}>
            <option value="exact">Exact</option>
            <option value="nearest_dollar">Nearest $1</option>
            <option value="nearest_five">Nearest $5</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={includeRecurring} onChange={(e) => setIncludeRecurring(e.target.checked)} />
          Include active repeat plans
        </label>
        {includeRecurring && <p className="text-sm">Tell those customers before the next charge. Servaia will not send that note for you.</p>}
        <button className="sv-btn sv-btn-secondary w-full" onClick={() => run(true)}>Preview</button>
        {preview && (
          <div className="space-y-3">
            <p className="font-semibold">{preview.length} prices will change</p>
            {grouped.map(([service, lines]) => (
              <div key={service}>
                <p className="font-semibold">{service}</p>
                {lines.map((line) => (
                  <div key={line.key} className="flex justify-between text-sm">
                    <span>{line.kind === 'customer' ? String(line.label).split(' · ')[0] : 'Default'}</span>
                    <span>${line.oldPrice.toFixed(2)} → ${line.newPrice.toFixed(2)}</span>
                  </div>
                ))}
              </div>
            ))}
            <button className="sv-btn sv-btn-primary w-full" onClick={() => run(false)}>Confirm raise</button>
          </div>
        )}
        {result && <p>{result}</p>}
        {batchId && <button className="sv-btn sv-btn-secondary w-full" onClick={undo}>Undo</button>}
        {error && <p className="sv-error">{error}</p>}
      </div>
    </div>
  )
}
