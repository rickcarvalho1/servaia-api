import { NextResponse } from 'next/server'
import { requireJobAccess } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/server'
import { resolveTimeZone, zonedLocalToIso, zonedDateKey } from '@/lib/timezone'
import { generateSeriesVisits } from '@/lib/visit-series-server'

export async function POST(request: Request) {
  const body = await request.json()
  const jobId = String(body.jobId || '')
  const access = await requireJobAccess(jobId)
  if (!access.ok) return access.response
  const admin = createAdminClient()
  const { data: job } = await admin.from('payments').select('id, business_id, series_id, scheduled_for, occurrence_date, job_status').eq('id', jobId).maybeSingle()
  if (!job || job.job_status !== 'scheduled') return NextResponse.json({ error: 'That visit is not scheduled.' }, { status: 409 })

  const scope = body.scope === 'future' ? 'future' : 'one'
  const { data: company } = await admin.from('service_companies').select('timezone').eq('id', job.business_id).maybeSingle()
  const timeZone = resolveTimeZone(company?.timezone)

  if (body.action === 'assign') {
    const assigned = String(body.assignedTo || '').trim() || null
    await admin.from('payments').update({ assigned_to: assigned }).eq('id', job.id)
    if (scope === 'future' && job.series_id) {
      await admin.from('visit_series').update({ assigned_to: assigned }).eq('id', job.series_id)
      await admin.from('payments').update({ assigned_to: assigned }).eq('series_id', job.series_id).eq('job_status', 'scheduled').gte('scheduled_for', job.scheduled_for)
    }
    return NextResponse.json({ success: true })
  }

  if (body.action === 'move') {
    const day = String(body.day || '')
    const time = String(body.time || '08:00')
    if (!day) return NextResponse.json({ error: 'Choose a day' }, { status: 400 })
    const scheduledFor = zonedLocalToIso(day, time, timeZone)
    await admin.from('payments').update({ scheduled_for: scheduledFor, occurrence_date: day }).eq('id', job.id)
    if (scope === 'future' && job.series_id) {
      await admin.from('visit_series').update({ time_local: time, start_date: day }).eq('id', job.series_id)
      const { data: later } = await admin.from('payments').select('id, occurrence_date').eq('series_id', job.series_id).eq('job_status', 'scheduled').gt('occurrence_date', job.occurrence_date || zonedDateKey(job.scheduled_for, timeZone))
      for (const row of later || []) {
        if (!row.occurrence_date) continue
        await admin.from('payments').update({
          scheduled_for: zonedLocalToIso(row.occurrence_date, time, timeZone),
        }).eq('id', row.id)
      }
    }
    return NextResponse.json({ success: true })
  }

  if (body.action === 'skip') {
    await admin.from('payments').update({
      job_status: 'skipped',
      payment_status: 'unpaid',
      skipped_at: new Date().toISOString(),
    }).eq('id', job.id)
    if (scope === 'future' && job.series_id) {
      await admin.from('visit_series').update({ status: 'stopped', updated_at: new Date().toISOString() }).eq('id', job.series_id)
      await admin.from('payments').update({
        job_status: 'skipped',
        payment_status: 'unpaid',
        skipped_at: new Date().toISOString(),
      }).eq('series_id', job.series_id).eq('job_status', 'scheduled')
    }
    return NextResponse.json({ success: true })
  }

  if (body.action === 'series') {
    if (!job.series_id) return NextResponse.json({ error: 'This visit is not part of a repeat series.' }, { status: 400 })
    const status = body.status === 'paused' || body.status === 'active' || body.status === 'stopped' ? body.status : null
    if (!status) return NextResponse.json({ error: 'Choose pause, resume, or stop.' }, { status: 400 })
    await admin.from('visit_series').update({ status, updated_at: new Date().toISOString() }).eq('id', job.series_id)
    if (status === 'stopped') {
      await admin.from('payments').update({ job_status: 'cancelled', cancelled_at: new Date().toISOString() }).eq('series_id', job.series_id).eq('job_status', 'scheduled').neq('id', job.id)
    }
    if (status === 'active') await generateSeriesVisits(job.business_id)
    return NextResponse.json({ success: true })
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}
