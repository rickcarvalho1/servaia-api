import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireBusinessMember } from '@/lib/auth'
import { getCompanyPlan } from '@/lib/company'
import { isProActive } from '@/lib/pro'
import { monthlyAmountCents, type RecurringFrequency } from '@/lib/schedule'

export async function GET() {
  const auth = await requireBusinessMember()
  if (!auth.ok) return auth.response

  const company = await getCompanyPlan(auth.membership.businessId)
  if (!company || !isProActive(company)) {
    return NextResponse.json({ proActive: false, activePlans: 0, monthlyTotalCents: 0, plans: [] })
  }

  const admin = createAdminClient()
  const { data: plans } = await admin
    .from('recurring_plans')
    .select('id, description, amount_cents, frequency, custom_interval_days, next_charge_date, status, customers(full_name, name)')
    .eq('business_id', auth.membership.businessId)
    .eq('status', 'active')

  const monthlyTotalCents = (plans || []).reduce(
    (sum: number, plan: { amount_cents: number; frequency: string; custom_interval_days: number | null }) =>
      sum +
      monthlyAmountCents(
        plan.amount_cents,
        plan.frequency as RecurringFrequency,
        plan.custom_interval_days,
      ),
    0,
  )

  return NextResponse.json({
    proActive: true,
    activePlans: (plans || []).length,
    monthlyTotalCents,
    plans: plans || [],
  })
}
