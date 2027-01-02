'use client'

import { resolveCustomTip, resolveStandingCustomTip, type CustomTipMode } from '@/lib/tips'

export default function CustomTipField({
  jobAmountCents,
  mode,
  value,
  standing = false,
  onMode,
  onValue,
}: {
  jobAmountCents?: number
  mode: CustomTipMode
  value: string
  standing?: boolean
  onMode: (mode: CustomTipMode) => void
  onValue: (value: string) => void
}) {
  const standingPreview = standing ? resolveStandingCustomTip({ mode, value }) : null
  const visitPreview = standing ? null : resolveCustomTip(jobAmountCents || 0, { mode, value })
  const preview = standingPreview || visitPreview
  const dollars = visitPreview?.ok ? visitPreview.dollars : null

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold">Custom</p>
        <div className="grid grid-cols-2 rounded-xl border border-[var(--line)] overflow-hidden">
          <button
            type="button"
            className={`min-h-10 px-4 text-sm font-semibold ${mode === 'percent' ? 'bg-[var(--accent)] text-white' : 'bg-white'}`}
            onClick={() => onMode('percent')}
          >
            %
          </button>
          <button
            type="button"
            className={`min-h-10 px-4 text-sm font-semibold ${mode === 'dollar' ? 'bg-[var(--accent)] text-white' : 'bg-white'}`}
            onClick={() => onMode('dollar')}
          >
            $
          </button>
        </div>
      </div>
      <label className="block text-sm">
        {mode === 'percent' ? 'Percent' : 'Dollar amount'}
        <input
          className="sv-input mt-1"
          inputMode="decimal"
          value={value}
          onChange={(e) => onValue(e.target.value)}
          placeholder={mode === 'percent' ? '18' : '10.00'}
        />
      </label>
      {mode === 'percent' && dollars && (
        <p className="text-sm font-semibold">Tip ${dollars}</p>
      )}
      {mode === 'percent' && standingPreview?.ok && standingPreview.standingTipPercent != null && (
        <p className="sv-muted text-sm">{standingPreview.standingTipPercent}% of each visit</p>
      )}
      {value && preview && !preview.ok && <p className="sv-error">{preview.error}</p>}
    </div>
  )
}
