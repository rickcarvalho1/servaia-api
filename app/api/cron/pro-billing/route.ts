import { NextRequest, NextResponse } from 'next/server'
import { runDueRecurringCharges, runDueRetries } from '@/lib/billing-jobs'

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const recurring = await runDueRecurringCharges()
  const retries = await runDueRetries()
  const { revertExpiredReferralTrials } = await import('@/lib/referrals')
  const referrals = await revertExpiredReferralTrials()
  return NextResponse.json({ recurring, retries, referrals })
}
