import { toCsv } from '@/lib/csv'
import { calculateApplicationFeeCents } from '@/lib/fees'
import { feeForPayment, isCollected, isRefund, paymentAmount, type ReportPayment } from '@/lib/reports'
import { zonedDateKey } from '@/lib/timezone'

export const QBO_INVOICE_LIMIT = 100
export const QBO_ROW_LIMIT = 1000

export const QBO_HELP = {
  invoices: 'https://quickbooks.intuit.com/learn-support/en-us/help-article/import-export-data-files/import-multiple-invoices/L7E9Xrd8l_US_en_US',
  bank: 'https://quickbooks.intuit.com/learn-support/en-us/help-article/bank-transactions/format-csv-files-excel-bank-transactions-quickbooks/L4BjLWckq_US_en_US',
  journals: 'https://quickbooks.intuit.com/learn-support/en-us/help-article/import-export-data-files/import-journal-entries-quickbooks-online/L4tQBwbs7_US_en_US',
}

export type QboFile = {
  name: string
  kind: 'journals' | 'invoices' | 'customers' | 'products' | 'accountant'
  csv: string
  rows: number
}

export function stableInvoiceNumber(paymentId: string): string {
  return `SV-${paymentId.replace(/-/g, '').slice(0, 12).toUpperCase()}`
}

export function splitInvoiceFiles(rows: Array<Record<string, string>>): QboFile[] {
  const files: QboFile[] = []
  let current: Array<Record<string, string>> = []
  let invoiceCount = 0
  let lastInvoice = ''

  const flush = () => {
    if (!current.length) return
    files.push({
      name: `quickbooks-invoices-${files.length + 1}.csv`,
      kind: 'invoices',
      csv: toCsv([
        ['Invoice number', 'Customer', 'Invoice date', 'Due date', 'Item amount', 'Item', 'Item quantity', 'Item rate'],
        ...current.map((row) => [
          row.invoiceNumber,
          row.customer,
          row.invoiceDate,
          row.dueDate,
          row.amount,
          row.item,
          row.quantity,
          row.rate,
        ]),
      ]),
      rows: current.length,
    })
    current = []
    invoiceCount = 0
    lastInvoice = ''
  }

  for (const row of rows) {
    const nextInvoice = row.invoiceNumber !== lastInvoice
    if (current.length >= QBO_ROW_LIMIT || (nextInvoice && invoiceCount >= QBO_INVOICE_LIMIT)) flush()
    current.push(row)
    if (nextInvoice) {
      invoiceCount += 1
      lastInvoice = row.invoiceNumber
    }
  }
  flush()
  return files
}

export function splitRowFiles(kind: QboFile['kind'], header: string[], rows: string[][], prefix: string): QboFile[] {
  const files: QboFile[] = []
  for (let i = 0; i < rows.length || (rows.length === 0 && i === 0); i += QBO_ROW_LIMIT) {
    const slice = rows.slice(i, i + QBO_ROW_LIMIT)
    files.push({
      name: `${prefix}-${files.length + 1}.csv`,
      kind,
      csv: toCsv([header, ...slice]),
      rows: slice.length,
    })
    if (rows.length === 0) break
  }
  return files
}

function money(value: number): string {
  return value.toFixed(2)
}

function usDate(iso: string, timeZone: string): string {
  const key = zonedDateKey(iso, timeZone)
  const [year, month, day] = key.split('-')
  return `${month}/${day}/${year}`
}

export function buildQuickBooksExport(params: {
  payments: ReportPayment[]
  customers: Array<{ id: string; full_name?: string | null; name?: string | null; email?: string | null; phone?: string | null }>
  services: Array<{ name: string; default_price?: number | string | null }>
  timeZone: string
  start: string
  end: string
}): {
  recommended: 'journals'
  files: QboFile[]
  accountant: QboFile
  notes: string[]
} {
  const inRange = params.payments.filter((payment) => {
    const when = payment.completed_at || payment.cancelled_at || payment.created_at
    const refundWhen = payment.refunded_at
    const inSale = when ? (() => { const key = zonedDateKey(when, params.timeZone); return key >= params.start && key <= params.end })() : false
    const inRefund = refundWhen ? (() => { const key = zonedDateKey(refundWhen, params.timeZone); return key >= params.start && key <= params.end })() : false
    return inSale || inRefund
  })

  const sales = inRange.filter((payment) => isCollected(payment) || isRefund(payment))
  const journalRows: string[][] = []
  const invoiceRows: Array<Record<string, string>> = []
  const accountantRows: string[][] = []

  for (const payment of sales) {
    const when = payment.completed_at || payment.created_at || ''
    const date = usDate(when, params.timeZone)
    const customer = payment.customers?.full_name || payment.customers?.name || 'Customer'
    const invoiceNumber = stableInvoiceNumber(payment.id)
    const gross = paymentAmount(payment)
    if (gross <= 0) continue
    const fee = feeForPayment(payment)
    const tip = Number(payment.tip_amount || 0)
    const cancelFee = payment.cancellation_fee_status === 'charged' ? Number(payment.cancellation_fee_amount || 0) : 0
    const extraFeeCents = (tip > 0 ? calculateApplicationFeeCents(Math.round(tip * 100)) : 0)
      + (cancelFee > 0 ? calculateApplicationFeeCents(Math.round(cancelFee * 100)) : 0)
    const feeAmount = fee.cents / 100 + extraFeeCents / 100
    const refunded = isRefund(payment)
    const refundAmount = refunded ? Math.min(gross, Number(payment.amount_refunded || gross)) : 0
    const collectedAmount = Math.max(0, gross - refundAmount + tip + cancelFee)
    const net = Math.max(0, collectedAmount - feeAmount)

    accountantRows.push([
      date,
      invoiceNumber,
      customer,
      refunded ? 'Refund' : 'Sale',
      money(gross),
      money(refundAmount),
      money(tip),
      money(cancelFee),
      money(collectedAmount),
      money(feeAmount),
      fee.estimated || extraFeeCents > 0 ? 'Estimated fee' : 'Stored fee',
      money(net),
      payment.payment_status || '',
    ])

    if (gross > 0) {
      const lines = payment.job_services?.length
        ? payment.job_services
        : [{ name: 'Service', price_charged: gross }]
      for (const line of lines) {
        const amount = Math.max(0, Number(line.price_charged || 0))
        if (amount <= 0) continue
        invoiceRows.push({
          invoiceNumber,
          customer,
          invoiceDate: date,
          dueDate: date,
          amount: money(amount),
          item: line.name || 'Service',
          quantity: '1',
          rate: money(amount),
        })
      }

      journalRows.push([invoiceNumber, date, 'Servaia Clearing', `${customer} ${invoiceNumber}`, money(gross), ''])
      journalRows.push([invoiceNumber, date, 'Sales', `${customer} ${invoiceNumber}`, '', money(gross)])
      if (feeAmount > 0) {
        journalRows.push([`${invoiceNumber}-FEE`, date, 'Servaia Fees', `Fee ${invoiceNumber}`, money(feeAmount), ''])
        journalRows.push([`${invoiceNumber}-FEE`, date, 'Servaia Clearing', `Fee ${invoiceNumber}`, '', money(feeAmount)])
      }
    }

    if (refunded && refundAmount > 0) {
      const refundDate = payment.refunded_at ? usDate(payment.refunded_at, params.timeZone) : date
      journalRows.push([`${invoiceNumber}-REF`, refundDate, 'Sales', `Refund ${invoiceNumber}`, money(refundAmount), ''])
      journalRows.push([`${invoiceNumber}-REF`, refundDate, 'Servaia Clearing', `Refund ${invoiceNumber}`, '', money(refundAmount)])
      if (feeAmount === 0) {
        const originalFee = feeForPayment({ ...payment, payment_status: 'charged', amount_refunded: 0 })
        if (originalFee.cents > 0) {
          const feeBack = originalFee.cents / 100
          journalRows.push([`${invoiceNumber}-FEEBACK`, refundDate, 'Servaia Clearing', `Fee returned ${invoiceNumber}`, money(feeBack), ''])
          journalRows.push([`${invoiceNumber}-FEEBACK`, refundDate, 'Servaia Fees', `Fee returned ${invoiceNumber}`, '', money(feeBack)])
        }
      }
    }
  }

  for (const payment of inRange) {
    const when = payment.completed_at || payment.cancelled_at || payment.created_at || ''
    const date = usDate(when, params.timeZone)
    const customer = payment.customers?.full_name || payment.customers?.name || 'Customer'
    const invoiceNumber = stableInvoiceNumber(payment.id)
    const tip = Number(payment.tip_amount || 0)
    if (tip > 0) {
      journalRows.push([`${invoiceNumber}-TIP`, date, 'Servaia Clearing', `Tip ${invoiceNumber}`, money(tip), ''])
      journalRows.push([`${invoiceNumber}-TIP`, date, 'Tips', `Tip ${customer} ${invoiceNumber}`, '', money(tip)])
    }
    const cancelFee = payment.cancellation_fee_status === 'charged' ? Number(payment.cancellation_fee_amount || 0) : 0
    if (cancelFee > 0) {
      journalRows.push([`${invoiceNumber}-CAN`, date, 'Servaia Clearing', `Cancellation ${invoiceNumber}`, money(cancelFee), ''])
      journalRows.push([`${invoiceNumber}-CAN`, date, 'Cancellation fees', `Cancellation ${customer} ${invoiceNumber}`, '', money(cancelFee)])
    }
    if (!isCollected(payment) && !isRefund(payment) && cancelFee > 0) {
      const feeAmount = calculateApplicationFeeCents(Math.round(cancelFee * 100)) / 100
      accountantRows.push([
        date,
        invoiceNumber,
        customer,
        'Cancellation fee',
        money(0),
        money(0),
        money(0),
        money(cancelFee),
        money(cancelFee),
        money(feeAmount),
        'Estimated fee',
        money(Math.max(0, cancelFee - feeAmount)),
        payment.payment_status || '',
      ])
    }
  }

  const journalFiles = splitRowFiles(
    'journals',
    ['Journal No.', 'Journal Date', 'Account Name', 'Journal/Description', 'Debits', 'Credits'],
    journalRows,
    'quickbooks-journals',
  )

  const customerFiles = splitRowFiles(
    'customers',
    ['Name', 'Email', 'Phone'],
    params.customers.map((customer) => [
      customer.full_name || customer.name || 'Customer',
      customer.email || '',
      customer.phone || '',
    ]),
    'quickbooks-customers',
  )

  const productFiles = splitRowFiles(
    'products',
    ['Product/Service Name', 'Sales Price', 'Income Account'],
    params.services.map((service) => [service.name, money(Number(service.default_price || 0)), 'Sales']),
    'quickbooks-products',
  )

  const accountant: QboFile = {
    name: 'accountant-summary.csv',
    kind: 'accountant',
    csv: toCsv([
      ['Date', 'Invoice number', 'Customer', 'Type', 'Gross', 'Refund', 'Tips', 'Cancellation fees', 'Total collected', 'Servaia fee', 'Fee source', 'Net', 'Status'],
      ...accountantRows,
    ]),
    rows: accountantRows.length,
  }

  return {
    recommended: 'journals',
    files: [...journalFiles, ...splitInvoiceFiles(invoiceRows), ...customerFiles, ...productFiles, accountant],
    accountant,
    notes: [
      'Recommended: import the journal files. They record the sale, the refund, and the Servaia fee, and they put the leftover amount in a Servaia Clearing account so a later bank deposit is not counted as income twice.',
      'Invoice files cannot include refunds or fees. Use them only if you bill from QuickBooks, and do not also import the same sales as journals.',
      'Do not import a bank CSV of payouts if your bank feed already brings those deposits in.',
      'Invoice import is unavailable if sales tax is set up in QuickBooks. Each invoice file holds at most 100 invoices and 1,000 rows.',
      'Sales receipt import is available on QuickBooks Online Advanced in the US. Customers and products can be imported on other plans.',
      'Journal import steps follow Intuit’s Import journal entries page, updated August 4, 2026: https://quickbooks.intuit.com/learn-support/en-us/help-article/import-export-data-files/import-journal-entries-quickbooks-online/L4tQBwbs7_US_en_US',
      'Invoice import limits follow Intuit’s Import multiple invoices page, updated December 17, 2026: https://quickbooks.intuit.com/learn-support/en-us/help-article/import-export-data-files/import-multiple-invoices/L7E9Xrd8l_US_en_US',
      'These files were not tested in a real QuickBooks account.',
    ],
  }
}

export function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && bStart <= aEnd
}
