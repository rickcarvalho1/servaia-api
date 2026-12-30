'use client'

import { useState } from 'react'
import { chartLabel, sparseChartLabels } from '@/lib/reports'

type Point = { key: string; amount: number; prior?: number }

export default function SalesChart({
  rows,
  compare = false,
}: {
  rows: Point[]
  compare?: boolean
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const max = Math.max(1, ...rows.map((row) => Math.max(row.amount, compare ? row.prior || 0 : 0)))
  const active = rows.find((row) => row.key === selected)
  const labelFor = (key: string) => (/^\d+$/.test(key) ? `${Number(key) % 12 || 12}${Number(key) < 12 ? 'am' : 'pm'}` : chartLabel(key))
  const shown = new Set(sparseChartLabels(rows.map((row) => row.key)))

  return (
    <div>
      <div className="flex items-end gap-px h-32">
        {rows.map((row) => (
          <button
            key={row.key}
            type="button"
            className="flex-1 min-w-0 h-full flex items-end justify-center gap-px"
            onClick={() => setSelected(row.key)}
            aria-label={`${labelFor(row.key)} $${row.amount.toFixed(2)}`}
          >
            {compare && (row.prior || 0) > 0 && (
              <span className="block w-1/2 rounded-t bg-[#c5d5cc]" style={{ height: `${Math.max(8, ((row.prior || 0) / max) * 100)}%` }} />
            )}
            {row.amount > 0 && (
              <span className={`block rounded-t bg-[var(--accent)] ${compare ? 'w-1/2' : 'w-full'}`} style={{ height: `${Math.max(8, (row.amount / max) * 100)}%` }} />
            )}
          </button>
        ))}
      </div>
      <div className="flex gap-px mt-2">
        {rows.map((row) => (
          <span key={row.key} className="flex-1 min-w-0 text-[10px] text-center sv-muted whitespace-nowrap">
            {shown.has(row.key) ? labelFor(row.key) : ''}
          </span>
        ))}
      </div>
      {compare && (
        <div className="flex gap-4 text-xs sv-muted mt-2">
          <span><span className="inline-block w-3 h-3 rounded-sm bg-[var(--accent)] mr-1" />This period</span>
          <span><span className="inline-block w-3 h-3 rounded-sm bg-[#c5d5cc] mr-1" />Prior period</span>
        </div>
      )}
      {active && (
        <p className="text-sm mt-2">
          {labelFor(active.key)}: ${active.amount.toFixed(2)}
          {compare ? ` · prior $${Number(active.prior || 0).toFixed(2)}` : ''}
        </p>
      )}
    </div>
  )
}
