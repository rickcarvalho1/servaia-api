import { NextResponse } from 'next/server'
import { sendDailyOwnerSummaries } from '@/lib/receipts'

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const dayKey = new Date().toISOString().slice(0, 10)
  const result = await sendDailyOwnerSummaries(dayKey)
  return NextResponse.json(result)
}
