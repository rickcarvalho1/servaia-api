import { createClient } from '@/lib/supabase/server'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import MarkPaidForm from '@/components/ui/MarkPaidForm'
import NeedsReviewCard from '@/components/ui/NeedsReviewCard'
import JobPaidActions from '@/components/ui/JobPaidActions'
import JobDoneButton from '@/components/ui/JobDoneButton'
import CancelJobButton from '@/components/ui/CancelJobButton'
import VisitActions from '@/components/ui/VisitActions'
import RefundButton from './RefundButton'
import JobLiveRefresh from '@/components/ui/JobLiveRefresh'
import { collectionLabel, remainingBalance } from '@/lib/offline-payments'
import { formatBusinessDate, formatBusinessTime, resolveTimeZone } from '@/lib/timezone'
import { repeatPatternLabel } from '@/lib/jobs-board'

function paidLine(job: any, timeZone: string) {
  if (!['paid', 'partial'].includes(job.payment_status)) return collectionLabel(job)
  const how = job.paid_method ? `by ${job.paid_method}` : ''
  const when = job.paid_at ? formatBusinessDate(job.paid_at, timeZone) : ''
  const who = job.paid_by_name ? `marked by ${job.paid_by_name}` : ''
  const check = job.paid_note ? ` · ${job.paid_note}` : ''
  return [`Paid ${how}`.trim(), when, who].filter(Boolean).join(', ') + check
}

export default async function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: member } = await supabase.from('team_members').select('role, service_companies(timezone)').eq('user_id', user.id).single()
  const timeZone = resolveTimeZone((member?.service_companies as any)?.timezone)
  const { data: job, error } = await supabase
    .from('payments')
    .select('*, customers(id, full_name, name, email, phone, address), job_services(id, name, price_charged)')
    .eq('id', id)
    .single()
  if (error || !job) notFound()
  const customer = job.customers as any
  const services = (job.job_services as any[]) ?? []
  const total = services.reduce((sum: number, line: any) => sum + Number(line.price_charged || 0), 0) || Number(job.amount || 0)
  const { data: series } = job.series_id
    ? await supabase.from('visit_series').select('frequency, custom_interval_days, status').eq('id', job.series_id).maybeSingle()
    : { data: null }
  const repeatLabel = repeatPatternLabel(series?.frequency, series?.custom_interval_days)

  return (
    <div className="sv-page space-y-4">
      <JobLiveRefresh jobId={job.id} status={job.payment_status} />
      <Link href="/dashboard/jobs" className="text-sm sv-muted">Jobs</Link>
      <h1 className="sv-title">{customer?.full_name || customer?.name || 'Job'}</h1>
      <div className="sv-card space-y-2">
        <p className="text-3xl font-bold">${total.toFixed(2)}</p>
        <p>{paidLine(job, timeZone)}</p>
        {job.scheduled_for && <p>{formatBusinessDate(job.scheduled_for, timeZone)} · {formatBusinessTime(job.scheduled_for, timeZone)}</p>}
        {job.assigned_to && <p>{job.assigned_to}</p>}
        {repeatLabel && <p>{repeatLabel}</p>}
        {customer?.address && <p>{customer.address}</p>}
      </div>
      <div className="sv-card space-y-2">
        {services.map((line: any, index: number) => (
          <div key={line.id || `${line.name}-${index}`} className="flex justify-between">
            <span>{line.name}</span>
            <span>${Number(line.price_charged).toFixed(2)}</span>
          </div>
        ))}
      </div>
      {job.job_status === 'scheduled' && <JobDoneButton jobId={job.id} />}
      {job.job_status === 'scheduled' && <VisitActions jobId={job.id} seriesId={job.series_id} seriesStatus={series?.status} assignedTo={job.assigned_to} />}
      {job.job_status === 'scheduled' && <CancelJobButton jobId={job.id} />}
      {job.payment_status === 'needs_review' && <NeedsReviewCard jobId={job.id} />}
      {['unpaid', 'partial'].includes(job.payment_status) && (
        <MarkPaidForm jobId={job.id} remaining={remainingBalance(job)} />
      )}
      {member?.role !== 'tech' && job.stripe_charge_id && job.payment_status !== 'refunded' && ['charged', 'succeeded'].includes(job.payment_status) && (
        <RefundButton jobId={job.id} stripeChargeId={job.stripe_charge_id} amount={Number(job.amount_received || job.amount || 0)} />
      )}
      <JobPaidActions
        jobId={job.id}
        canUndo={member?.role === 'owner' && ['paid', 'partial'].includes(job.payment_status)}
        canResend={member?.role !== 'tech' && ['charged', 'succeeded', 'paid', 'partial', 'refunded'].includes(job.payment_status)}
      />
    </div>
  )
}
