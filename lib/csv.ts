export function csvSafeCell(value: unknown): string {
  const raw = value == null ? '' : String(value)
  const guarded = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
  return `"${guarded.replace(/"/g, '""')}"`
}

export function toCsv(rows: Array<Array<unknown>>): string {
  return rows.map((row) => row.map(csvSafeCell).join(',')).join('\n')
}

export function downloadName(prefix: string, start: string, end: string): string {
  return `${prefix}-${start}-to-${end}.csv`
}
