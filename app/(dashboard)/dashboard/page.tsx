'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { DollarSign, Users, Briefcase, TrendingUp, ArrowUpRight, Clock, CheckCircle2, AlertCircle, TrendingDown, Minus, Plus, Calendar, ChevronRight } from 'lucide-react'
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar, Cell } from 'recharts'
import OnboardingChecklist from '@/components/OnboardingChecklist'

type Period = 'today' | 'week' | 'month' | 'year' | 'all' | 'custom'

const PERIODS: { label: string; value: Period }[] = [
  { label: 'Today', value: 'today' },
  { label: 'This Week', value: 'week' },
  { label: 'This Month', value: 'month' },
  { label: 'This Year', value: 'year' },
  { label: 'All Time', value: 'all' },
  { label: 'Custom', value: 'custom' },
]

function getPeriodRange(period: Period): { current: { start: Date; end: Date } | null; previous: { start: Date; end: Date } | null } {
  const now = new Date()
  if (period === 'today') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59)
    const prevStart = new Date(start); prevStart.setDate(prevStart.getDate() - 1)
    const prevEnd = new Date(end); prevEnd.setDate(prevEnd.getDate() - 1)
    return { current: { start, end }, previous: { start: prevStart, end: prevEnd } }
  }
  if (period === 'week') {
    const start = new Date(now); start.setDate(now.getDate() - now.getDay()); start.setHours(0,0,0,0)
    const end = new Date(now)
    const prevStart = new Date(start); prevStart.setDate(prevStart.getDate() - 7)
    const prevEnd = new Date(start); prevEnd.setDate(prevEnd.getDate() - 1); prevEnd.setHours(23,59,59)
    return { current: { start, end }, previous: { start: prevStart, end: prevEnd } }
  }
  if (period === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1)
    const end = new Date(now)
    const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    const prevEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59)
    return { current: { start, end }, previous: { start: prevStart, end: prevEnd } }
  }
  if (period === 'year') {
    const start = new Date(now.getFullYear(), 0, 1)
    const end = new Date(now)
    const prevStart = new Date(now.getFullYear() - 1, 0, 1)
    const prevEnd = new Date(now.getFullYear() - 1, 11, 31, 23, 59, 59)
    return { current: { start, end }, previous: { start: prevStart, end: prevEnd } }
  }
  return { current: null, previous: null }
}

function getPeriodStart(period: Period): string | null {
  const now = new Date()
  if (period === 'today') return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
  if (period === 'week') {
    const d = new Date(now); d.setDate(d.getDate() - d.getDay()); d.setHours(0,0,0,0)
    return d.toISOString()
  }
  if (period === 'month') return new Date(now.getFullYear(), now.getMonth(), 1).toISOString()
  if (period === 'year') return new Date(now.getFullYear(), 0, 1).toISOString()
  return null
}

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days < 7) return `${days}d ago`
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function ComparisonBadge({ current, previous, period }: { current: number; previous: number; period: Period }) {
  if (period === 'all' || period === 'custom' || (previous === 0 && current === 0)) return null
  const label = period === 'today' ? 'vs yesterday' : period === 'week' ? 'vs last week' : period === 'month' ? 'vs last month' : 'vs last year'
  if (previous === 0 && current > 0) return (
    <div className="flex items-center gap-1 mt-1.5">
      <TrendingUp size={11} style={{ color: '#3DBF7F' }} />
      <span className="text-xs font-semibold" style={{ color: '#3DBF7F' }}>New {label}</span>
    </div>
  )
  if (previous === 0) return null
  const pct = ((current - previous) / previous) * 100
  const up = pct >= 0
  const flat = Math.abs(pct) < 0.5
  if (flat) return (
    <div className="flex items-center gap-1 mt-1.5">
      <Minus size={11} style={{ color: '#6B7490' }} />
      <span className="text-xs font-medium" style={{ color: '#6B7490' }}>Flat {label}</span>
    </div>
  )
  return (
    <div className="flex items-center gap-1 mt-1.5">
      {up ? <TrendingUp size={11} style={{ color: '#3DBF7F' }} /> : <TrendingDown size={11} style={{ color: '#E05252' }} />}
      <span className="text-xs font-semibold" style={{ color: up ? '#3DBF7F' : '#E05252' }}>
        {up ? '+' : ''}{pct.toFixed(1)}% {label}
      </span>
    </div>
  )
}

function buildChartData(payments: any[], period: Period, customStart?: string, customEnd?: string) {
  if (!payments.length) return []
  const now = new Date()
  const data: { label: string; revenue: number }[] = []
  if (period === 'today') {
    for (let h = 0; h <= now.getHours(); h++) {
      const label = `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`
      const revenue = payments.filter(p => p.completed_at && new Date(p.completed_at).getHours() === h).reduce((s, p) => s + Number(p.amount || 0), 0)
      data.push({ label, revenue })
    }
  } else if (period === 'week') {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    for (let d = 0; d < 7; d++) {
      const revenue = payments.filter(p => p.completed_at && new Date(p.completed_at).getDay() === d).reduce((s, p) => s + Number(p.amount || 0), 0)
      data.push({ label: days[d], revenue })
    }
  } else if (period === 'month') {
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
    for (let d = 1; d <= daysInMonth; d++) {
      const revenue = payments.filter(p => p.completed_at && new Date(p.completed_at).getDate() === d).reduce((s, p) => s + Number(p.amount || 0), 0)
      data.push({ label: String(d), revenue })
    }
  } else if (period === 'year' || period === 'all') {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    for (let m = 0; m < 12; m++) {
      const revenue = payments.filter(p => p.completed_at && new Date(p.completed_at).getMonth() === m).reduce((s, p) => s + Number(p.amount || 0), 0)
      data.push({ label: months[m], revenue })
    }
  } else if (period === 'custom' && customStart && customEnd) {
    const start = new Date(customStart); const end = new Date(customEnd)
    const diffDays = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24))
    if (diffDays <= 31) {
      for (let d = 0; d <= diffDays; d++) {
        const date = new Date(start); date.setDate(date.getDate() + d)
        const label = `${date.getMonth() + 1}/${date.getDate()}`
        const revenue = payments.filter(p => { if (!p.completed_at) return false; return new Date(p.completed_at).toDateString() === date.toDateString() }).reduce((s, p) => s + Number(p.amount || 0), 0)
        data.push({ label, revenue })
      }
    } else {
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
      const seen = new Set<string>()
      payments.forEach(p => { if (!p.completed_at) return; const d = new Date(p.completed_at); seen.add(`${d.getFullYear()}-${d.getMonth()}`) })
      Array.from(seen).sort().forEach(key => {
        const [year, month] = key.split('-').map(Number)
        const label = `${months[month]} ${year}`
        const revenue = payments.filter(p => { if (!p.completed_at) return false; const d = new Date(p.completed_at); return d.getFullYear() === year && d.getMonth() === month }).reduce((s, p) => s + Number(p.amount || 0), 0)
        data.push({ label, revenue })
      })
    }
  }
  return data
}

function buildServiceData(jobs: any[], period: Period, periodStart: string | null, customStart?: string, customEnd?: string) {
  const serviceTotals: Record<string, number> = {}
  jobs.forEach(job => {
    if (!job.completed_at) return
    const jobDate = new Date(job.completed_at)
    if (period === 'custom' && customStart && customEnd) {
      if (jobDate < new Date(customStart) || jobDate > new Date(customEnd)) return
    } else if (periodStart && jobDate < new Date(periodStart)) return
    if (job.job_services) {
      job.job_services.forEach((s: any) => {
        const name = s.name || 'Unknown'
        serviceTotals[name] = (serviceTotals[name] || 0) + Number(s.price_charged || 0)
      })
    }
  })
  return Object.entries(serviceTotals).map(([name, revenue]) => ({ name, revenue })).sort((a, b) => b.revenue - a.revenue).slice(0, 8)
}

const SERVICE_COLORS = ['#C9A84C', '#3DBF7F', '#4F8EF7', '#E05252', '#9B59B6', '#1ABC9C', '#E67E22', '#34495E']

export default function DashboardPage() {
  const supabase = createClient()
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [firstName, setFirstName] = useState('there')
  const [businessId, setBusinessId] = useState('')
  const [companyData, setCompanyData] = useState<any>(null)
  const [period, setPeriod] = useState<Period>('month')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [allPayments, setAllPayments] = useState<any[]>([])
  const [recentJobs, setRecentJobs] = useState<any[]>([])
  const [allJobs, setAllJobs] = useState<any[]>([])
  const [customers, setCustomers] = useState<any[]>([])
  const [pendingCards, setPendingCards] = useState<any[]>([])
  const [proSummary, setProSummary] = useState<any>(null)

  useEffect(() => { loadData() }, [])

  async function loadData() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { router.push('/login'); return }
    const { data: member } = await supabase.from('team_members').select('*, service_companies(id, name)').eq('user_id', user.id).single()
    if (!member || !(member.service_companies as any)?.id) { router.push('/login'); return }
    const bizId = (member.service_companies as any).id
    setBusinessId(bizId)
    setFirstName(member.full_name?.split(' ')[0] || 'there')
    const [
      { data: pays },
      { data: jobs },
      { data: allJobsData },
      { data: custs },
      { data: pending },
      { data: coData },
    ] = await Promise.all([
      supabase.from('payments').select('id, amount, payment_status, completed_at').eq('business_id', bizId).in('payment_status', ['charged', 'succeeded']),
      supabase.from('payments').select('id, amount, payment_status, completed_at, customers(full_name), job_services(name, price_charged)').eq('business_id', bizId).order('completed_at', { ascending: false }).limit(5),
      supabase.from('payments').select('id, amount, payment_status, completed_at, job_services(name, price_charged)').eq('business_id', bizId).in('payment_status', ['charged', 'succeeded']),
      supabase.from('customers').select('id, card_status').eq('business_id', bizId),
      supabase.from('customers').select('id, full_name').eq('business_id', bizId).eq('card_status', 'pending'),
      supabase.from('service_companies').select('stripe_connect_status, onboarding_dismissed').eq('id', bizId).single(),
    ])
    setAllPayments(pays || [])
    setRecentJobs(jobs || [])
    setAllJobs(allJobsData || [])
    setCustomers(custs || [])
    setPendingCards(pending || [])
    setCompanyData(coData)
    try {
      const summaryRes = await fetch('/api/pro/summary')
      if (summaryRes.ok) setProSummary(await summaryRes.json())
    } catch {}
    setLoading(false)
  }

  const periodStart = getPeriodStart(period)
  const periodRanges = getPeriodRange(period)

  const filteredPayments = (() => {
    if (period === 'custom' && customStart && customEnd) {
      return allPayments.filter(p => { if (!p.completed_at) return false; const d = new Date(p.completed_at); return d >= new Date(customStart) && d <= new Date(customEnd + 'T23:59:59') })
    }
    if (periodStart) return allPayments.filter(p => p.completed_at && new Date(p.completed_at) >= new Date(periodStart))
    return allPayments
  })()

  const prevFilteredPayments = (() => {
    if (!periodRanges.previous) return []
    return allPayments.filter(p => {
      if (!p.completed_at) return false
      const d = new Date(p.completed_at)
      return d >= periodRanges.previous!.start && d <= periodRanges.previous!.end
    })
  })()

  // Always compute current month revenue for the hero
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString()
  const monthRevenue = allPayments.filter(p => p.completed_at && new Date(p.completed_at) >= new Date(monthStart)).reduce((s, p) => s + Number(p.amount || 0), 0)
  const monthJobs = allPayments.filter(p => p.completed_at && new Date(p.completed_at) >= new Date(monthStart)).length

  const periodRevenue = filteredPayments.reduce((s, p) => s + Number(p.amount || 0), 0)
  const prevRevenue = prevFilteredPayments.reduce((s, p) => s + Number(p.amount || 0), 0)
  const periodJobs = filteredPayments.length
  const prevJobs = prevFilteredPayments.length
  const avgJobValue = periodJobs > 0 ? periodRevenue / periodJobs : 0
  const prevAvgJobValue = prevJobs > 0 ? prevRevenue / prevJobs : 0
  const totalCustomers = customers.length
  const authorizedCards = customers.filter(c => c.card_status === 'authorized' || c.card_status === 'active').length
  const pendingCardCount = pendingCards.length

  const chartData = buildChartData(filteredPayments, period, customStart, customEnd)
  const hasChartData = chartData.some(d => d.revenue > 0)
  const serviceData = buildServiceData(allJobs, period, periodStart, customStart, customEnd)

  const periodLabel = period === 'custom' && customStart && customEnd
    ? `${new Date(customStart).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${new Date(customEnd).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
    : PERIODS.find(p => p.value === period)?.label || 'This Month'

  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  if (loading) return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-[#DDE1EC] border-t-[#C9A84C] rounded-full animate-spin" />
        <p className="text-[#6B7490] text-sm">Loading dashboard…</p>
      </div>
    </div>
  )

  return (
    <div className="max-w-6xl mx-auto">

      {/* ── HERO ────────────────────────────────────────────────────── */}
      <div className="bg-[#0E1117] px-4 lg:px-8 pt-8 pb-6">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6 mb-6">
          <div>
            <p className="text-[#6B7490] text-sm mb-1">{greeting}, {firstName}</p>
            <p className="text-xs text-[#4A5268]">{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</p>
          </div>
        </div>

        {/* Month revenue hero */}
        <div className="rounded-2xl bg-[#141920] border border-[rgba(201,168,76,0.15)] p-6 mb-5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <p className="text-xs font-bold tracking-[0.15em] uppercase text-[#4A5268] mb-2">Collected This Month</p>
              <p className="font-mono font-black text-white leading-none" style={{ fontSize: 'clamp(2.5rem, 8vw, 4rem)' }}>
                ${monthRevenue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <p className="text-[#7A8499] text-sm mt-2">{monthJobs} payment{monthJobs !== 1 ? 's' : ''} received</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/dashboard/jobs/new"
                className="flex items-center gap-2 px-5 py-3 bg-[#C9A84C] text-[#0A0C10] font-bold text-sm rounded-xl hover:bg-[#E8C96A] transition-all active:scale-[0.98] shadow-lg shadow-[rgba(201,168,76,0.2)]">
                <Plus size={16} />
                New Job
              </Link>
              <Link href="/dashboard/jobs?filter=today"
                className="flex items-center gap-2 px-5 py-3 bg-[rgba(255,255,255,0.06)] text-white font-semibold text-sm rounded-xl hover:bg-[rgba(255,255,255,0.1)] transition border border-[rgba(255,255,255,0.08)]">
                <Calendar size={16} />
                Today's Jobs
              </Link>
              <Link href="/dashboard/customers/new"
                className="flex items-center gap-2 px-5 py-3 bg-[rgba(255,255,255,0.06)] text-white font-semibold text-sm rounded-xl hover:bg-[rgba(255,255,255,0.1)] transition border border-[rgba(255,255,255,0.08)]">
                <Users size={16} />
                Add Customer
              </Link>
            </div>
          </div>
        </div>
      </div>

      <div className="p-4 lg:p-8 space-y-6">

        {businessId && <OnboardingChecklist businessId={businessId} companyData={companyData} />}

        {proSummary?.proActive ? (
          <div className="bg-white rounded-2xl shadow-sm p-5" style={{ border: '1px solid #DDE1EC' }}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold text-[#0E1117]">Recurring plans</h2>
              <Link href="/dashboard/recurring" className="text-xs font-semibold text-[#C9A84C] hover:underline">Manage</Link>
            </div>
            <p className="text-2xl font-bold font-mono text-[#0E1117]">
              ${(Number(proSummary.monthlyTotalCents || 0) / 100).toFixed(2)}
              <span className="text-sm font-medium text-[#6B7490] ml-2">/ month</span>
            </p>
            <p className="text-sm text-[#6B7490] mt-1">{proSummary.activePlans} active plan{proSummary.activePlans === 1 ? '' : 's'}</p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl shadow-sm p-5 flex items-center justify-between gap-4" style={{ border: '1px solid #DDE1EC' }}>
            <div>
              <h2 className="font-semibold text-[#0E1117]">Servaia Pro</h2>
              <p className="text-sm text-[#6B7490]">Recurring billing, invoices, retries, reviews, and ACH. $99/month.</p>
            </div>
            <Link href="/dashboard/billing" className="px-4 py-2 bg-[#0E1117] text-white text-sm font-semibold rounded-lg">Upgrade</Link>
          </div>
        )}

        {pendingCardCount > 0 && (
          <div className="flex items-center gap-3 px-4 py-3.5 rounded-xl text-sm" style={{ background: 'rgba(232,160,32,0.08)', border: '1px solid rgba(232,160,32,0.2)' }}>
            <AlertCircle size={16} style={{ color: '#E8A020', flexShrink: 0 }} />
            <span className="font-medium" style={{ color: '#0E1117' }}>
              {pendingCardCount} customer{pendingCardCount > 1 ? 's' : ''} still need{pendingCardCount === 1 ? 's' : ''} to authorize their card:{' '}
              {pendingCards.map((c: any) => c.full_name).join(', ')}
            </span>
            <Link href="/dashboard/customers" className="ml-auto font-semibold flex items-center gap-1 hover:underline flex-shrink-0" style={{ color: '#E8A020' }}>
              Fix <ArrowUpRight size={12} />
            </Link>
          </div>
        )}

        {/* ── PERIOD SELECTOR ─────────────────────────────────────── */}
        <div>
          <div className="flex gap-1 bg-white rounded-xl p-1 shadow-sm overflow-x-auto" style={{ border: '1px solid #DDE1EC' }}>
            {PERIODS.map(p => (
              <button key={p.value} onClick={() => setPeriod(p.value)}
                className={`flex-1 min-w-fit px-3 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${period === p.value ? 'bg-[#0E1117] text-white' : 'text-[#6B7490] hover:text-[#0E1117] hover:bg-gray-50'}`}>
                {p.label}
              </button>
            ))}
          </div>
          {period === 'custom' && (
            <div className="mt-3 flex flex-col sm:flex-row gap-3 bg-white rounded-xl p-4 shadow-sm" style={{ border: '1px solid #DDE1EC' }}>
              <div className="flex-1">
                <label className="block text-xs font-bold tracking-widest uppercase text-[#6B7490] mb-1.5">Start Date</label>
                <input type="date" value={customStart} onChange={e => setCustomStart(e.target.value)} className="w-full px-3 py-2.5 border border-[#DDE1EC] rounded-lg text-sm text-[#0E1117] outline-none focus:border-[#C9A84C] bg-[#F8F9FC]" />
              </div>
              <div className="flex-1">
                <label className="block text-xs font-bold tracking-widest uppercase text-[#6B7490] mb-1.5">End Date</label>
                <input type="date" value={customEnd} onChange={e => setCustomEnd(e.target.value)} className="w-full px-3 py-2.5 border border-[#DDE1EC] rounded-lg text-sm text-[#0E1117] outline-none focus:border-[#C9A84C] bg-[#F8F9FC]" />
              </div>
            </div>
          )}
        </div>

        {/* ── STAT CARDS ──────────────────────────────────────────── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Link href="/dashboard/jobs" className="bg-white rounded-2xl p-4 lg:p-5 shadow-sm hover:shadow-md transition-shadow" style={{ border: '1px solid #DDE1EC' }}>
            <div className="flex items-center justify-between mb-3">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: 'rgba(201,168,76,0.1)' }}>
                <DollarSign size={18} style={{ color: '#C9A84C' }} />
              </div>
              <span className="text-xs font-medium truncate max-w-[80px] text-right" style={{ color: '#6B7490' }}>{periodLabel}</span>
            </div>
            <div className="text-xl lg:text-2xl font-bold font-mono tracking-tight" style={{ color: '#0E1117' }}>${periodRevenue.toFixed(2)}</div>
            <div className="text-xs mt-1" style={{ color: '#6B7490' }}>Revenue</div>
            <ComparisonBadge current={periodRevenue} previous={prevRevenue} period={period} />
          </Link>

          <Link href="/dashboard/jobs" className="bg-white rounded-2xl p-4 lg:p-5 shadow-sm hover:shadow-md transition-shadow" style={{ border: '1px solid #DDE1EC' }}>
            <div className="flex items-center justify-between mb-3">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: 'rgba(79,142,247,0.1)' }}>
                <Briefcase size={18} style={{ color: '#4F8EF7' }} />
              </div>
              <span className="text-xs font-medium truncate max-w-[80px] text-right" style={{ color: '#6B7490' }}>{periodLabel}</span>
            </div>
            <div className="text-xl lg:text-2xl font-bold font-mono tracking-tight" style={{ color: '#0E1117' }}>{periodJobs}</div>
            <div className="text-xs mt-1" style={{ color: '#6B7490' }}>Jobs Completed</div>
            <ComparisonBadge current={periodJobs} previous={prevJobs} period={period} />
          </Link>

          <Link href="/dashboard/jobs" className="bg-white rounded-2xl p-4 lg:p-5 shadow-sm hover:shadow-md transition-shadow" style={{ border: '1px solid #DDE1EC' }}>
            <div className="flex items-center justify-between mb-3">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: 'rgba(61,191,127,0.1)' }}>
                <TrendingUp size={18} style={{ color: '#3DBF7F' }} />
              </div>
              <span className="text-xs font-medium truncate max-w-[80px] text-right" style={{ color: '#6B7490' }}>{periodLabel}</span>
            </div>
            <div className="text-xl lg:text-2xl font-bold font-mono tracking-tight" style={{ color: '#0E1117' }}>${avgJobValue.toFixed(2)}</div>
            <div className="text-xs mt-1" style={{ color: '#6B7490' }}>Avg Job Value</div>
            <ComparisonBadge current={avgJobValue} previous={prevAvgJobValue} period={period} />
          </Link>

          <Link href="/dashboard/customers" className="bg-white rounded-2xl p-4 lg:p-5 shadow-sm hover:shadow-md transition-shadow" style={{ border: '1px solid #DDE1EC' }}>
            <div className="flex items-center justify-between mb-3">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: 'rgba(79,142,247,0.1)' }}>
                <Users size={18} style={{ color: '#4F8EF7' }} />
              </div>
              <span className="text-xs font-medium" style={{ color: '#6B7490' }}>Cards on file</span>
            </div>
            <div className="text-xl lg:text-2xl font-bold font-mono tracking-tight" style={{ color: '#0E1117' }}>{authorizedCards} / {totalCustomers}</div>
            <div className="text-xs mt-1" style={{ color: '#6B7490' }}>Active Customers</div>
          </Link>
        </div>

        {/* ── CHART ───────────────────────────────────────────────── */}
        <div className="bg-white rounded-2xl shadow-sm p-6" style={{ border: '1px solid #DDE1EC' }}>
          <div className="flex items-center justify-between mb-6">
            <h2 className="font-semibold text-[#0E1117]">Revenue — {periodLabel}</h2>
          </div>
          {hasChartData ? (
            <ResponsiveContainer width="100%" height={200}>
              <AreaChart data={chartData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="revenueGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#C9A84C" stopOpacity={0.15} />
                    <stop offset="95%" stopColor="#C9A84C" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#F0F0F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6B7490' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#6B7490' }} axisLine={false} tickLine={false} tickFormatter={v => v === 0 ? '$0' : `$${v >= 1000 ? `${(v/1000).toFixed(1)}k` : v}`} />
                <Tooltip formatter={(value: any) => [`$${Number(value).toFixed(2)}`, 'Revenue']} contentStyle={{ borderRadius: '12px', border: '1px solid #DDE1EC', fontSize: '12px' }} />
                <Area type="monotone" dataKey="revenue" stroke="#C9A84C" strokeWidth={2} fill="url(#revenueGrad)" dot={false} activeDot={{ r: 4, fill: '#C9A84C' }} />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-48 flex flex-col items-center justify-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-[#F8F9FC] flex items-center justify-center">
                <TrendingUp size={20} className="text-[#DDE1EC]" />
              </div>
              <p className="text-sm text-[#6B7490]">No revenue data for {periodLabel.toLowerCase()}</p>
              <Link href="/dashboard/jobs/new" className="text-xs font-semibold text-[#C9A84C] hover:underline">
                Mark your first job done →
              </Link>
            </div>
          )}
        </div>

        {serviceData.length > 0 && (
          <div className="bg-white rounded-2xl shadow-sm p-6" style={{ border: '1px solid #DDE1EC' }}>
            <h2 className="font-semibold text-[#0E1117] mb-6">Revenue by Service — {periodLabel}</h2>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={serviceData} margin={{ top: 0, right: 0, left: -20, bottom: 40 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F0F0F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6B7490' }} axisLine={false} tickLine={false} angle={-35} textAnchor="end" interval={0} />
                <YAxis tick={{ fontSize: 11, fill: '#6B7490' }} axisLine={false} tickLine={false} tickFormatter={v => v === 0 ? '$0' : `$${v >= 1000 ? `${(v/1000).toFixed(1)}k` : v}`} />
                <Tooltip formatter={(value: any) => [`$${Number(value).toFixed(2)}`, 'Revenue']} contentStyle={{ borderRadius: '12px', border: '1px solid #DDE1EC', fontSize: '12px' }} />
                <Bar dataKey="revenue" radius={[6, 6, 0, 0]}>
                  {serviceData.map((_, index) => <Cell key={index} fill={SERVICE_COLORS[index % SERVICE_COLORS.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* ── RECENT ACTIVITY ─────────────────────────────────────── */}
        <div className="bg-white rounded-2xl shadow-sm" style={{ border: '1px solid #DDE1EC' }}>
          <div className="flex items-center justify-between px-6 py-4" style={{ borderBottom: '1px solid #DDE1EC' }}>
            <h2 className="font-semibold text-[#0E1117]">Recent Payments</h2>
            <Link href="/dashboard/jobs" className="text-xs font-semibold flex items-center gap-1 text-[#C9A84C] hover:underline">
              View all <ChevronRight size={12} />
            </Link>
          </div>

          {!recentJobs || recentJobs.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <div className="w-16 h-16 rounded-2xl bg-[#F8F9FC] border border-[#DDE1EC] flex items-center justify-center mx-auto mb-4">
                <DollarSign size={28} className="text-[#DDE1EC]" />
              </div>
              <p className="font-semibold text-[#0E1117] mb-1">No payments yet</p>
              <p className="text-sm text-[#6B7490] mb-4">Add your first customer to get started.</p>
              <Link href="/dashboard/customers/new"
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0E1117] text-white text-sm font-semibold rounded-xl hover:bg-[#1a2130] transition">
                <Plus size={14} /> Add First Customer
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[#DDE1EC]">
              {recentJobs.map((job: any) => {
                const statusColor = (job.payment_status === 'charged' || job.payment_status === 'succeeded') ? '#3DBF7F'
                  : job.payment_status === 'failed' ? '#E05252'
                  : job.payment_status === 'manual_collection' ? '#C9A84C'
                  : '#E8A020'

                return (
                  <Link key={job.id} href={`/dashboard/jobs/${job.id}`}
                    className="flex items-center gap-4 px-6 py-4 hover:bg-[#F8F9FC] transition-colors group">
                    <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{ background: `${statusColor}18` }}>
                      {(job.payment_status === 'charged' || job.payment_status === 'succeeded') && <CheckCircle2 size={16} style={{ color: statusColor }} />}
                      {job.payment_status === 'failed' && <AlertCircle size={16} style={{ color: statusColor }} />}
                      {job.payment_status === 'pending' && <Clock size={16} style={{ color: statusColor }} />}
                      {job.payment_status === 'manual_collection' && <DollarSign size={16} style={{ color: statusColor }} />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate text-[#0E1117]">
                        {(job.customers as any)?.full_name || 'Unknown'}
                      </p>
                      <p className="text-xs truncate text-[#6B7490]">
                        {(job.job_services as any[])?.map((s: any) => s.name).join(', ') || '—'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold font-mono text-[#0E1117]">${Number(job.amount).toFixed(2)}</p>
                      <p className="text-xs text-[#6B7490]">{job.completed_at ? timeAgo(job.completed_at) : '—'}</p>
                    </div>
                    <ChevronRight size={14} className="text-[#DDE1EC] group-hover:text-[#6B7490] transition-colors shrink-0" />
                  </Link>
                )
              })}
            </div>
          )}
        </div>

      </div>
    </div>
  )
}
