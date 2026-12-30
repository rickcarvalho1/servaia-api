import { NextResponse } from 'next/server'
import { requireBusinessMember } from '@/lib/auth'
import { toCsv } from '@/lib/csv'

export async function POST(request: Request) {
  const auth = await requireBusinessMember({ roles: ['owner', 'manager'] })
  if (!auth.ok) return auth.response
  const body = await request.json()
  const rows = Array.isArray(body.rows) ? body.rows : []
  const csv = toCsv(rows)
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${String(body.filename || 'report.csv')}"`,
    },
  })
}
