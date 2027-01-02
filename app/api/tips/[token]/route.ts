import { NextResponse } from 'next/server'
import { chargeJobTip, loadTipPage } from '@/lib/tip-server'
import { resolveCustomTip, tipAmountCents } from '@/lib/tips'

export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const loaded = await loadTipPage(token)
  if (!loaded.ok) return NextResponse.json({ error: loaded.error }, { status: loaded.error === 'expired' ? 410 : 404 })
  return NextResponse.json({
    businessName: loaded.businessName,
    logoUrl: loaded.logoUrl,
    amount: (loaded.jobAmountCents / 100).toFixed(2),
    percents: loaded.percents,
    tipsEnabled: loaded.tipsEnabled,
    alreadyTipped: loaded.alreadyTipped,
    tipAmount: Number(loaded.payment.tip_amount || 0).toFixed(2),
  })
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const loaded = await loadTipPage(token)
  if (!loaded.ok) return NextResponse.json({ error: loaded.error }, { status: loaded.error === 'expired' ? 410 : 404 })
  const body = await request.json()
  let tipCents = 0
  if (body.customPercent != null && body.customPercent !== '') {
    const resolved = resolveCustomTip(loaded.jobAmountCents, { mode: 'percent', value: body.customPercent })
    if (!resolved.ok) return NextResponse.json({ error: resolved.error }, { status: 400 })
    tipCents = resolved.cents
  } else if (body.customDollars != null && body.customDollars !== '') {
    const resolved = resolveCustomTip(loaded.jobAmountCents, { mode: 'dollar', value: body.customDollars })
    if (!resolved.ok) return NextResponse.json({ error: resolved.error }, { status: 400 })
    tipCents = resolved.cents
  } else {
    tipCents = tipAmountCents(loaded.jobAmountCents, { percent: body.percent })
  }
  const result = await chargeJobTip({ paymentId: loaded.payment.id, tipCents, source: 'receipt' })
  if (!result.ok) return NextResponse.json({ error: result.error, code: 'code' in result ? result.code : undefined }, { status: result.status })
  return NextResponse.json({ success: true, amount: (result.amountCents / 100).toFixed(2), alreadyTipped: result.alreadyTipped })
}
