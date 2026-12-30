import { NextResponse } from 'next/server'
import { generateSeriesVisits } from '@/lib/visit-series-server'
import { sendDueReminders } from '@/lib/visit-messages-server'

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const generated = await generateSeriesVisits()
  const reminders = await sendDueReminders()
  return NextResponse.json({ generated, reminders })
}
