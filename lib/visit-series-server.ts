import { createAdminClient } from '@/lib/supabase/server'
import { resolveTimeZone, todayKey } from '@/lib/timezone'
import {
  doubleChargeWarning,
  seriesPriceAtCompletion,
  validateVisitSeries,
  visitDatesInHorizon,
  visitScheduledFor,
  type VisitFrequency,
} from '@/lib/visit-series'

export async function generateSeriesVisits(businessId?: string) {
  const admin = createAdminClient()
  let query = admin.from('visit_series').select('*').eq('status', 'active')
  if (businessId) query = query.eq('business_id', businessId)
  const { data: seriesRows } = await query
  let created = 0
  for (const series of seriesRows || []) {
    created += await generateOneSeries(series)
  }
  return { created }
}

async function generateOneSeries(series: any) {
  const admin = createAdminClient()
  const { data: company } = await admin.from('service_companies').select('timezone').eq('id', series.business_id).maybeSingle()
  const timeZone = resolveTimeZone(company?.timezone)
  const today = todayKey(timeZone)
  const { data: existing } = await admin
    .from('payments')
    .select('occurrence_date, job_status, skipped_at')
    .eq('series_id', series.id)
  const existingDates = (existing || []).map((row: any) => String(row.occurrence_date || '')).filter(Boolean)
  const skippedDates = (existing || []).filter((row: any) => row.skipped_at || row.job_status === 'skipped').map((row: any) => String(row.occurrence_date || ''))
  const dates = visitDatesInHorizon({
    frequency: series.frequency,
    customIntervalDays: series.custom_interval_days,
    startDate: series.start_date,
    endDate: series.end_date,
    timeLocal: series.time_local,
    fromDate: series.start_date > today ? series.start_date : today,
    existingDates,
    skippedDates,
  })
  let created = 0
  const services = Array.isArray(series.services) ? series.services : []
  for (const date of dates) {
    const amount = series.fixed_price != null
      ? Number(series.fixed_price)
      : services.reduce((sum: number, line: any) => sum + Number(line.price || 0), 0)
    const { data: job, error } = await admin.from('payments').insert({
      business_id: series.business_id,
      customer_id: series.customer_id,
      series_id: series.id,
      occurrence_date: date,
      scheduled_for: visitScheduledFor(date, series.time_local, timeZone),
      assigned_to: series.assigned_to || null,
      notes: series.notes || null,
      job_status: 'scheduled',
      payment_status: 'pending',
      amount,
      sms_sent: false,
      email_sent: false,
    }).select('id').maybeSingle()
    if (error || !job) continue
    const { data: confirmed } = await admin.from('payments').select('id').eq('series_id', series.id).eq('occurrence_date', date).maybeSingle()
    if (confirmed?.id && confirmed.id !== job.id) {
      await admin.from('payments').delete().eq('id', job.id)
      continue
    }
    if (services.length) {
      await admin.from('job_services').insert(services.map((line: any) => ({
        job_id: job.id,
        service_id: line.serviceId || null,
        name: line.name,
        price_charged: Number(line.price || 0),
        is_custom: !line.serviceId,
      })))
    }
    created += 1
  }
  return created
}

export async function createVisitSeries(input: {
  businessId: string
  customerId: string
  frequency: VisitFrequency
  customIntervalDays?: number | null
  startDate: string
  endDate?: string | null
  timeLocal: string
  assignedTo?: string | null
  fixedPrice?: number | null
  services: Array<{ serviceId?: string | null; name: string; price: number }>
  quoteId?: string | null
  firstJobId?: string | null
  confirmBoth?: boolean
}) {
  const error = validateVisitSeries(input)
  if (error) return { ok: false as const, error }
  const admin = createAdminClient()
  const { data: plan } = await admin.from('recurring_plans').select('id').eq('customer_id', input.customerId).eq('status', 'active').maybeSingle()
  const warning = doubleChargeWarning(Boolean(plan), true)
  if (warning && !input.confirmBoth) return { ok: false as const, error: warning, needsConfirm: true }

  const { data: series, error: insertError } = await admin.from('visit_series').insert({
    business_id: input.businessId,
    customer_id: input.customerId,
    quote_id: input.quoteId || null,
    frequency: input.frequency,
    custom_interval_days: input.customIntervalDays || null,
    start_date: input.startDate,
    end_date: input.endDate || null,
    time_local: input.timeLocal,
    assigned_to: input.assignedTo || null,
    fixed_price: input.fixedPrice ?? null,
    services: input.services,
    status: 'active',
  }).select('*').single()
  if (insertError || !series) return { ok: false as const, error: insertError?.message || 'Could not save the repeat visits' }

  if (input.firstJobId) {
    const { data: company } = await admin.from('service_companies').select('timezone').eq('id', input.businessId).maybeSingle()
    const timeZone = resolveTimeZone(company?.timezone)
    const amount = input.fixedPrice ?? input.services.reduce((sum, line) => sum + Number(line.price || 0), 0)
    await admin.from('payments').update({
      series_id: series.id,
      occurrence_date: input.startDate,
      scheduled_for: visitScheduledFor(input.startDate, input.timeLocal, timeZone),
      assigned_to: input.assignedTo || null,
      amount: amount > 0 ? amount : undefined,
      job_status: 'scheduled',
    }).eq('id', input.firstJobId)
  }

  await generateOneSeries(series)
  return { ok: true as const, seriesId: series.id as string }
}

export async function refreshSeriesPrice(jobId: string) {
  const admin = createAdminClient()
  const { data: job } = await admin.from('payments').select('id, series_id, customer_id, amount, job_services(id, service_id, price_charged)').eq('id', jobId).maybeSingle()
  if (!job?.series_id) return
  const { data: series } = await admin.from('visit_series').select('fixed_price').eq('id', job.series_id).maybeSingle()
  if (series?.fixed_price != null) {
    await admin.from('payments').update({ amount: Number(series.fixed_price) }).eq('id', jobId)
    return
  }
  const lines = job.job_services || []
  const saved: number[] = []
  for (const line of lines) {
    if (!line.service_id) {
      saved.push(Number(line.price_charged || 0))
      continue
    }
    const { data: price } = await admin.from('customer_services').select('price').eq('customer_id', job.customer_id).eq('service_id', line.service_id).maybeSingle()
    const next = price?.price != null ? Number(price.price) : Number(line.price_charged || 0)
    saved.push(next)
    if (next !== Number(line.price_charged || 0)) {
      await admin.from('job_services').update({ price_charged: next }).eq('id', line.id)
    }
  }
  const amount = seriesPriceAtCompletion({ savedPrices: saved })
  if (amount > 0) await admin.from('payments').update({ amount }).eq('id', jobId)
}
