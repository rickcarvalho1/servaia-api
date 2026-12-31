import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { assertSameBusiness, requireBusinessMember } from '@/lib/auth'
import { requireProAccess } from '@/lib/company'
import { resolveTimeZone, zonedLocalToIso } from '@/lib/timezone'
import { createVisitSeries, generateSeriesVisits } from '@/lib/visit-series-server'
import type { VisitFrequency } from '@/lib/visit-series'

export async function PUT() {
  const auth = await requireBusinessMember()
  if (!auth.ok) return auth.response
  const { generateSeriesVisits } = await import('@/lib/visit-series-server')
  // Generation is limited to the signed-in member's business. The unique
  // series/date index makes a concurrent cron run skip visits already created.
  const result = await generateSeriesVisits(auth.membership.businessId)
  return NextResponse.json(result)
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { customerId, services, assignedTo, notes, businessId } = body
    if (!customerId || !services || services.length === 0) {
      return NextResponse.json({ error: 'customerId and services are required' }, { status: 400 })
    }

    const auth = await requireBusinessMember()
    if (!auth.ok) return auth.response
    if (businessId) {
      const same = assertSameBusiness(auth.membership, businessId)
      if (!same.ok) return same.response
    }

    const supabase = await createAdminClient()
    const { data: customer } = await supabase.from('customers').select('id, business_id').eq('id', customerId).maybeSingle()
    if (!customer) return NextResponse.json({ error: 'Customer not found' }, { status: 404 })
    const sameCustomer = assertSameBusiness(auth.membership, customer.business_id)
    if (!sameCustomer.ok) return sameCustomer.response

    const { data: company } = await supabase.from('service_companies').select('timezone').eq('id', auth.membership.businessId).maybeSingle()
    const timeZone = resolveTimeZone(company?.timezone)
    const day = String(body.day || '').trim()
    const time = String(body.time || '08:00').trim()
    const scheduledFor = day ? zonedLocalToIso(day, time, timeZone) : body.scheduledFor
    if (!scheduledFor) return NextResponse.json({ error: 'Choose a day and time' }, { status: 400 })

    const repeat = String(body.repeat || 'never')
    const lines = services.map((s: any) => ({
      serviceId: s.serviceId || null,
      name: s.name,
      price: parseFloat(s.price) || 0,
    }))
    const amount = lines.reduce((sum: number, line: { price: number }) => sum + line.price, 0)

    if (repeat !== 'never') {
      const pro = await requireProAccess({ roles: ['owner', 'manager'], feature: 'Repeat visits' })
      if (!pro.ok) return pro.response
      const frequency = (repeat === 'every_2_weeks' ? 'biweekly' : repeat === 'every_4_weeks' ? 'four_weeks' : repeat) as VisitFrequency
      const created = await createVisitSeries({
        businessId: auth.membership.businessId,
        customerId,
        frequency,
        customIntervalDays: body.customDays,
        startDate: day,
        endDate: body.endDate || null,
        timeLocal: time,
        assignedTo: assignedTo || null,
        fixedPrice: body.fixedPrice ? Number(body.fixedPrice) : null,
        services: lines,
        quoteId: body.quoteId || null,
        firstJobId: body.jobId || null,
        confirmBoth: Boolean(body.confirmBoth),
      })
      if (!created.ok) return NextResponse.json({ error: created.error, needsConfirm: created.needsConfirm }, { status: created.needsConfirm ? 409 : 400 })
      return NextResponse.json({ success: true, seriesId: created.seriesId, jobId: body.jobId || null })
    }

    if (body.jobId) {
      await supabase.from('payments').update({
        scheduled_for: scheduledFor,
        assigned_to: assignedTo || null,
        notes: notes || null,
        amount: amount > 0 ? amount : undefined,
        job_status: 'scheduled',
      }).eq('id', body.jobId).eq('business_id', auth.membership.businessId)
      return NextResponse.json({ success: true, jobId: body.jobId })
    }

    const { data: job, error } = await supabase
      .from('payments')
      .insert({
        business_id: auth.membership.businessId,
        customer_id: customerId,
        scheduled_for: scheduledFor,
        assigned_to: assignedTo || null,
        notes: notes || null,
        job_status: 'scheduled',
        payment_status: 'pending',
        amount,
        sms_sent: false,
        email_sent: false,
      })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (job && lines.length > 0) {
      await supabase.from('job_services').insert(lines.map((s: any) => ({
        job_id: job.id,
        service_id: s.serviceId || null,
        name: s.name,
        price_charged: s.price,
        is_custom: !s.serviceId,
      })))
    }
    await generateSeriesVisits(auth.membership.businessId)
    return NextResponse.json({ success: true, jobId: job.id })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
