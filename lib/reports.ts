import {
  calculateAchCharge,
  calculateApplicationFeeCents,
  dollarsToCents,
  isAchPaymentMethod,
} from '@/lib/fees'
import {
  collectedAmount,
  isCollectedPayment,
  isUnpaidPayment,
  receivedAmount,
  refundedAmount,
} from '@/lib/offline-payments'
import { addDaysKey, inDateRange, zonedDateKey } from '@/lib/timezone'

export const REPORT_DEFINITIONS = {
  collected: 'All money received in these dates, including payments that were later refunded. Unpaid jobs and jobs that still need review are not counted.',
  refunds: 'Money refunded in these dates, even if the original payment was earlier.',
  servaiaFees: 'Servaia fees kept on card and bank payments. A full refund also returns the Servaia fee, so that fee is not kept. Cash and check have no Servaia fee.',
  afterFees: 'Collected minus refunds minus Servaia fees kept.',
  byService: 'Completed job line items, using the price charged on that job.',
  byMethod: 'Collected amounts grouped by card, bank, cash/check, or invoice.',
  topCustomers: 'Customers ranked by collected job amounts in the selected dates.',
  newCustomers: 'Customers added during the selected dates.',
  notSeen: 'Customers with no completed job in the last 60 days.',
  cardsOnFile: 'Customers with a saved card or bank account.',
  completedJobs: 'Jobs marked done in the selected dates, including cash and check.',
  averageJob: 'Collected divided by completed jobs.',
  byCrew: 'Completed jobs grouped by the crew member on the job.',
  failedPayments: 'Card or bank charges that did not go through.',
  unpaidInvoices: 'Invoices that are not charged yet.',
  cashToCollect: 'Completed jobs that are unpaid, partly paid, or still need review.',
} as const

export type ReportPayment = {
  id: string
  amount?: number | string | null
  payment_status?: string | null
  job_status?: string | null
  completed_at?: string | null
  created_at?: string | null
  assigned_to?: string | null
  crew_member?: string | null
  payment_method_type?: string | null
  application_fee_cents?: number | string | null
  platform_fee_cents?: number | string | null
  application_fee?: number | string | null
  amount_received?: number | string | null
  amount_refunded?: number | string | null
  refunded_at?: string | null
  customer_id?: string | null
  customers?: { id?: string; full_name?: string | null; name?: string | null; payment_method?: string | null; card_status?: string | null } | null
  job_services?: Array<{ name?: string | null; price_charged?: number | string | null }> | null
}

export type ReportCustomer = {
  id: string
  full_name?: string | null
  name?: string | null
  card_status?: string | null
  payment_method?: string | null
  created_at?: string | null
}

export type ReportInvoice = {
  id: string
  status?: string | null
  total_cents?: number | null
  customer_id?: string | null
  created_at?: string | null
}

const CARD_OK = new Set(['charged', 'succeeded'])

export function fillDaySeries(start: string | null, end: string | null, amounts: Record<string, number>) {
  const keys = Object.keys(amounts).sort()
  const from = start || keys[0]
  const to = end || keys[keys.length - 1]
  if (!from || !to) return []
  const rows: Array<{ date: string; amount: number }> = []
  let cursor = from
  while (cursor <= to && rows.length < 400) {
    rows.push({ date: cursor, amount: amounts[cursor] || 0 })
    cursor = addDaysKey(cursor, 1)
  }
  return rows
}

export function fillWeekSeries(start: string | null, end: string | null, amounts: Record<string, number>) {
  const days = fillDaySeries(start, end, amounts)
  const rows: Array<{ date: string; amount: number }> = []
  for (let index = 0; index < days.length; index += 7) {
    const slice = days.slice(index, index + 7)
    rows.push({
      date: slice[0].date,
      amount: slice.reduce((sum, row) => sum + row.amount, 0),
    })
  }
  return rows
}

export function chartGrain(period: string, dayCount: number): 'day' | 'week' | 'month' {
  if (period === 'year' || period === 'last_year') return 'month'
  if (dayCount > 62) return 'week'
  return 'day'
}

export function sparseChartLabels(keys: string[]) {
  if (keys.length <= 4) return keys
  const last = keys.length - 1
  const indexes = [0, Math.round(last / 3), Math.round((2 * last) / 3), last]
  return [...new Set(indexes.map((index) => keys[index]))]
}

export function fillMonthSeries(start: string | null, end: string | null, amounts: Record<string, number>) {
  const keys = Object.keys(amounts).sort()
  const from = (start || keys[0] || '').slice(0, 7)
  const to = (end || keys[keys.length - 1] || '').slice(0, 7)
  if (!from || !to) return []
  const rows: Array<{ month: string; amount: number }> = []
  let year = Number(from.slice(0, 4))
  let month = Number(from.slice(5, 7))
  const endYear = Number(to.slice(0, 4))
  const endMonth = Number(to.slice(5, 7))
  while ((year < endYear || (year === endYear && month <= endMonth)) && rows.length < 36) {
    const key = `${year}-${String(month).padStart(2, '0')}`
    rows.push({ month: key, amount: amounts[key] || 0 })
    month += 1
    if (month > 12) {
      month = 1
      year += 1
    }
  }
  return rows
}

export function previousPeriodCopy(period: string, previous: number | null | undefined) {
  if (previous == null) return 'No earlier period to compare'
  if (Number(previous) === 0) {
    if (period === 'today') return 'No sales yesterday'
    if (period === 'week') return 'No sales last week'
    if (period === 'month') return 'No sales last month'
    if (period === 'year' || period === 'last_year') return 'No sales last year'
    return 'No sales last period'
  }
  const word = period === 'today' ? 'yesterday' : period === 'week' ? 'last week' : period === 'month' ? 'last month' : period === 'year' || period === 'last_year' ? 'last year' : 'last period'
  return `Last ${word.replace('last ', '')}: $${Number(previous).toFixed(2)}`
}

export function chartLabel(key: string) {
  if (/^\d{4}-\d{2}$/.test(key)) {
    const [year, month] = key.split('-').map(Number)
    return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(key)) {
    const [year, month, day] = key.split('-').map(Number)
    return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
  }
  return key
}

export function paymentAmount(payment: ReportPayment): number {
  return receivedAmount(payment)
}

export function isCollected(payment: ReportPayment): boolean {
  return receivedAmount(payment) > 0
}

export function isRefund(payment: ReportPayment): boolean {
  return refundedAmount(payment) > 0
}

export function storedFeeCents(payment: ReportPayment): number | null {
  const candidates = [payment.application_fee_cents, payment.platform_fee_cents, payment.application_fee]
  for (const raw of candidates) {
    if (raw == null || raw === '') continue
    const value = Number(raw)
    if (!Number.isFinite(value)) continue
    if (raw === payment.application_fee && payment.application_fee_cents == null && payment.platform_fee_cents == null) {
      return Math.max(0, dollarsToCents(value))
    }
    return Math.max(0, Math.round(value))
  }
  return null
}

export function feeForPayment(payment: ReportPayment): { cents: number; estimated: boolean } {
  if (!CARD_OK.has(String(payment.payment_status || '')) && payment.payment_status !== 'refunded') {
    return { cents: 0, estimated: false }
  }
  const received = receivedAmount(payment)
  const refunded = refundedAmount(payment)
  if (received > 0 && refunded + 0.001 >= received) {
    return { cents: 0, estimated: false }
  }
  if (payment.payment_status === 'manual_collection') return { cents: 0, estimated: false }
  const stored = storedFeeCents(payment)
  const keptRatio = received > 0 ? Math.max(0, 1 - refunded / received) : 1
  if (stored != null) return { cents: Math.round(stored * keptRatio), estimated: false }
  const amountCents = dollarsToCents(paymentAmount(payment))
  if (isAchPaymentMethod(payment.payment_method_type)) {
    return { cents: Math.round(calculateAchCharge(amountCents).applicationFeeCents * keptRatio), estimated: true }
  }
  if (payment.customers?.payment_method === 'cash_check' || payment.customers?.payment_method === 'invoice') {
    return { cents: 0, estimated: false }
  }
  return { cents: Math.round(calculateApplicationFeeCents(amountCents) * keptRatio), estimated: true }
}

export function methodLabel(payment: ReportPayment): string {
  if (payment.payment_status === 'manual_collection' || payment.customers?.payment_method === 'cash_check') return 'Cash or check'
  if (payment.customers?.payment_method === 'invoice') return 'Invoice'
  if (isAchPaymentMethod(payment.payment_method_type)) return 'Bank'
  return 'Card'
}

export function customerName(customer?: { full_name?: string | null; name?: string | null } | null): string {
  return customer?.full_name || customer?.name || 'Customer'
}

export async function fetchAllRows<T>(
  loadPage: (from: number, to: number) => Promise<T[]>,
  pageSize = 1000,
): Promise<T[]> {
  const rows: T[] = []
  let from = 0
  while (true) {
    const page = await loadPage(from, from + pageSize - 1)
    rows.push(...page)
    if (page.length < pageSize) break
    from += pageSize
  }
  return rows
}

export function buildReports(params: {
  payments: ReportPayment[]
  customers: ReportCustomer[]
  invoices: ReportInvoice[]
  timeZone: string
  start: string | null
  end: string | null
  previousStart: string | null
  previousEnd: string | null
  now?: Date
}) {
  const inRange = (payment: ReportPayment) =>
    inDateRange(payment.completed_at || payment.created_at, params.timeZone, params.start, params.end)
  const refundInRange = (payment: ReportPayment) =>
    isRefund(payment) && inDateRange(payment.refunded_at || payment.completed_at || payment.created_at, params.timeZone, params.start, params.end)
  const inPrev = (payment: ReportPayment) =>
    inDateRange(payment.completed_at || payment.created_at, params.timeZone, params.previousStart, params.previousEnd)

  const current = params.payments.filter(inRange)
  const previous = params.payments.filter(inPrev)
  const collectedRows = current.filter(isCollected)
  const refundRows = params.payments.filter(refundInRange)
  const prevCollected = previous.filter(isCollected)

  const collected = collectedRows.reduce((sum, row) => sum + paymentAmount(row), 0)
  const refunds = refundRows.reduce((sum, row) => sum + refundedAmount(row), 0)
  let feeCents = 0
  let feesEstimated = false
  for (const row of collectedRows) {
    const fee = feeForPayment(row)
    feeCents += fee.cents
    if (fee.estimated) feesEstimated = true
  }
  const servaiaFees = feeCents / 100
  const afterFees = collected - refunds - servaiaFees
  const prevCollectedTotal = prevCollected.reduce((sum, row) => sum + paymentAmount(row), 0)
  const prevRefunds = params.payments.filter((payment) => isRefund(payment) && inDateRange(payment.refunded_at || payment.completed_at || payment.created_at, params.timeZone, params.previousStart, params.previousEnd)).reduce((sum, row) => sum + refundedAmount(row), 0)
  const prevFees = prevCollected.reduce((sum, row) => sum + feeForPayment(row).cents, 0) / 100
  const previousAfterFees = prevCollectedTotal - prevRefunds - prevFees

  const byDay: Record<string, number> = {}
  const byWeek: Record<string, number> = {}
  const byMonth: Record<string, number> = {}
  for (const row of collectedRows) {
    const key = zonedDateKey(row.completed_at || row.created_at || '', params.timeZone)
    byDay[key] = (byDay[key] || 0) + paymentAmount(row)
    const weekStart = key
    byWeek[weekStart] = (byWeek[weekStart] || 0) + paymentAmount(row)
    const month = key.slice(0, 7)
    byMonth[month] = (byMonth[month] || 0) + paymentAmount(row)
  }

  const byService: Record<string, { revenue: number; count: number }> = {}
  for (const row of collectedRows) {
    for (const line of row.job_services || []) {
      const name = line.name || 'Service'
      if (!byService[name]) byService[name] = { revenue: 0, count: 0 }
      byService[name].revenue += Number(line.price_charged || 0)
      byService[name].count += 1
    }
  }

  const byMethod: Record<string, { revenue: number; count: number }> = {}
  for (const row of collectedRows) {
    const label = methodLabel(row)
    if (!byMethod[label]) byMethod[label] = { revenue: 0, count: 0 }
    byMethod[label].revenue += paymentAmount(row)
    byMethod[label].count += 1
  }

  const customerSales: Record<string, { id: string; name: string; revenue: number; jobs: number; lastJob: string | null }> = {}
  for (const row of collectedRows) {
    const id = row.customer_id || row.customers?.id || customerName(row.customers)
    if (!customerSales[id]) {
      customerSales[id] = { id, name: customerName(row.customers), revenue: 0, jobs: 0, lastJob: null }
    }
    customerSales[id].revenue += paymentAmount(row)
    customerSales[id].jobs += 1
    const when = row.completed_at || row.created_at || null
    if (when && (!customerSales[id].lastJob || when > customerSales[id].lastJob!)) customerSales[id].lastJob = when
  }

  const lastJobByCustomer: Record<string, string> = {}
  for (const row of params.payments) {
    if (!isCollected(row) && !isRefund(row)) continue
    const id = row.customer_id || row.customers?.id
    const when = row.completed_at || row.created_at
    if (!id || !when) continue
    if (!lastJobByCustomer[id] || when > lastJobByCustomer[id]) lastJobByCustomer[id] = when
  }

  const now = params.now || new Date()
  const sixty = new Date(now.getTime() - 60 * 86400000).toISOString()
  const notSeen = params.customers.filter((customer) => {
    const last = lastJobByCustomer[customer.id]
    return !last || last < sixty
  })

  const newCustomers = params.customers.filter((customer) =>
    inDateRange(customer.created_at, params.timeZone, params.start, params.end),
  )

  const cardsOnFile = params.customers.filter((customer) =>
    ['authorized', 'active'].includes(String(customer.card_status || '')),
  )

  const completedJobs = collectedRows.length
  const averageJob = completedJobs > 0 ? collected / completedJobs : 0

  const byCrew: Record<string, { name: string; jobs: number; revenue: number }> = {}
  for (const row of collectedRows) {
    const name = row.crew_member || row.assigned_to || 'Unassigned'
    if (!byCrew[name]) byCrew[name] = { name, jobs: 0, revenue: 0 }
    byCrew[name].jobs += 1
    byCrew[name].revenue += paymentAmount(row)
  }

  const failedPayments = current.filter((row) => row.payment_status === 'failed')
  const unpaidInvoices = params.invoices.filter((invoice) =>
    ['draft', 'failed', 'processing'].includes(String(invoice.status || '')),
  )
  const cashToCollect = current.filter((row) => isUnpaidPayment(row) && row.job_status === 'completed')

  return {
    definitions: REPORT_DEFINITIONS,
    sales: {
      collected,
      refunds,
      servaiaFees,
      feesEstimated,
      afterFees,
      previousCollected: prevCollectedTotal,
      previousAfterFees,
      byDay: fillDaySeries(params.start, params.end, byDay),
      byWeek: fillWeekSeries(params.start, params.end, byDay),
      byMonth: fillMonthSeries(params.start, params.end, byMonth),
      byService: Object.entries(byService).map(([name, data]) => ({ name, ...data })).sort((a, b) => b.revenue - a.revenue),
      byMethod: Object.entries(byMethod).map(([name, data]) => ({ name, ...data })).sort((a, b) => b.revenue - a.revenue),
    },
    customers: {
      top: Object.values(customerSales).sort((a, b) => b.revenue - a.revenue),
      history: Object.values(customerSales).sort((a, b) => b.revenue - a.revenue),
      newCustomers,
      notSeen,
      cardsOnFile,
    },
    jobs: {
      completedJobs,
      averageJob,
      byCrew: Object.values(byCrew).sort((a, b) => b.revenue - a.revenue),
    },
    unpaid: {
      failedPayments,
      unpaidInvoices,
      cashToCollect,
    },
  }
}
