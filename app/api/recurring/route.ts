import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireCustomerAccess } from '@/lib/auth'
import { requireProAccess } from '@/lib/company'
import { dollarsToCents } from '@/lib/fees'
import { firstChargeDate, validateRecurringSchedule, type RecurringFrequency } from '@/lib/schedule'

export async function GET() {
  const access = await requireProAccess({ feature: 'Recurring billing' })
  if (!access.ok) return access.response

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('recurring_plans')
    .select('*, customers(id, full_name, name, email)')
    .eq('business_id', access.membership.businessId)
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ plans: data || [] })
}

export async function POST(request: Request) {
  const access = await requireProAccess({ roles: ['owner', 'manager'], feature: 'Recurring billing' })
  if (!access.ok) return access.response

  const body = await request.json()
  const customerId = String(body.customerId || '')
  if (!customerId) {
    return NextResponse.json({ error: 'customerId is required' }, { status: 400 })
  }

  const customerAccess = await requireCustomerAccess(customerId)
  if (!customerAccess.ok) return customerAccess.response

  const amountCents = body.amountCents != null ? Math.round(Number(body.amountCents)) : dollarsToCents(body.amount)
  const frequency = body.frequency as RecurringFrequency
  const scheduleError = validateRecurringSchedule({
    frequency,
    customIntervalDays: body.customIntervalDays,
    startDate: body.startDate,
    endDate: body.endDate || null,
  })
  if (scheduleError) return NextResponse.json({ error: scheduleError }, { status: 400 })
  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    return NextResponse.json({ error: 'Amount must be greater than $0' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: customer } = await admin
    .from('customers')
    .select('id, business_id, stripe_payment_method, card_status')
    .eq('id', customerId)
    .eq('business_id', access.membership.businessId)
    .maybeSingle()

  if (!customer) {
    return NextResponse.json({ error: 'Customer does not belong to this business' }, { status: 403 })
  }

  if (!customer.stripe_payment_method) {
    return NextResponse.json({ error: 'Customer needs a card or bank account on file' }, { status: 402 })
  }

  const { data: plan, error } = await admin
    .from('recurring_plans')
    .insert({
      business_id: access.membership.businessId,
      customer_id: customerId,
      description: body.description || 'Recurring service',
      amount_cents: amountCents,
      frequency,
      custom_interval_days: frequency === 'custom' ? Number(body.customIntervalDays) : null,
      start_date: body.startDate,
      end_date: body.endDate || null,
      next_charge_date: firstChargeDate(body.startDate),
      status: 'active',
    })
    .select()
    .single()

  if (error || !plan) {
    return NextResponse.json({ error: error?.message || 'Failed to create recurring plan' }, { status: 500 })
  }

  return NextResponse.json({ success: true, plan })
}
