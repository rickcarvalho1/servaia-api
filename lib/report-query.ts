export function reportQuery(period: string, anchor: string, start?: string, end?: string) {
  const params = new URLSearchParams({ period })
  if (anchor) params.set('anchor', anchor)
  if (period === 'custom' && start && end) {
    params.set('start', start)
    params.set('end', end)
  }
  return params.toString()
}

export function formatRangeLabel(start?: string | null, end?: string | null) {
  if (!start || !end) return 'All dates'
  const fmt = (key: string) => {
    const [year, month, day] = key.split('-').map(Number)
    return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
  }
  return start === end ? fmt(start) : `${fmt(start)} – ${fmt(end)}`
}

export function shiftAnchor(period: string, anchor: string, direction: -1 | 1) {
  const [year, month, day] = anchor.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (period === 'week') date.setUTCDate(date.getUTCDate() + direction * 7)
  else if (period === 'month') date.setUTCMonth(date.getUTCMonth() + direction)
  else if (period === 'year' || period === 'last_year') date.setUTCFullYear(date.getUTCFullYear() + direction)
  else date.setUTCDate(date.getUTCDate() + direction)
  return date.toISOString().slice(0, 10)
}
