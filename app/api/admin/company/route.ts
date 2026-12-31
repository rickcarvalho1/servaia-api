import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/server'
import {
  businessDisplayName,
  deleteBlockers,
  namesMatchForDelete,
  type AdminCompany,
  type AdminPayment,
  type AdminQuoteDeposit,
} from '@/lib/admin-metrics'

async function fetchAll<T>(
  run: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = []
  let from = 0
  const pageSize = 1000
  while (true) {
    const { data, error } = await run(from, from + pageSize - 1)
    if (error) throw new Error(error.message)
    const page = data ?? []
    rows.push(...page)
    if (page.length < pageSize) break
    from += pageSize
  }
  return rows
}

async function deleteBusinessRows(admin: ReturnType<typeof createAdminClient>, companyId: string) {
  const payments = await fetchAll<{ id: string }>((from, to) =>
    admin.from('payments').select('id').eq('business_id', companyId).range(from, to),
  )
  const paymentIds = payments.map((payment) => payment.id)
  if (paymentIds.length > 0) {
    await admin.from('job_services').delete().in('job_id', paymentIds)
    await admin.from('photos').delete().in('job_id', paymentIds)
  }

  const customers = await fetchAll<{ id: string }>((from, to) =>
    admin.from('customers').select('id').eq('business_id', companyId).range(from, to),
  )
  const customerIds = customers.map((customer) => customer.id)
  if (customerIds.length > 0) {
    await admin.from('customer_services').delete().in('customer_id', customerIds)
  }

  let quotes: Array<{ id: string; status: string }> = []
  try {
    quotes = await fetchAll<{ id: string; status: string }>((from, to) =>
      admin.from('quotes').select('id, status').eq('business_id', companyId).range(from, to),
    )
  } catch {
    quotes = []
  }

  const lockedQuotes = quotes.filter((quote) => quote.status !== 'draft')
  if (lockedQuotes.length > 0) {
    throw new Error('This business has quotes that were already sent, so it cannot be deleted.')
  }

  const quoteIds = quotes.map((quote) => quote.id)
  if (quoteIds.length > 0) {
    await admin.from('quote_line_items').delete().in('quote_id', quoteIds)
    await admin.from('quotes').delete().in('id', quoteIds)
  }

  let invoices: Array<{ id: string }> = []
  try {
    invoices = await fetchAll<{ id: string }>((from, to) =>
      admin.from('invoices').select('id').eq('business_id', companyId).range(from, to),
    )
  } catch {
    invoices = []
  }
  const invoiceIds = invoices.map((invoice) => invoice.id)
  if (invoiceIds.length > 0) {
    await admin.from('invoice_line_items').delete().in('invoice_id', invoiceIds)
  }

  await Promise.all([
    admin.from('photos').delete().eq('business_id', companyId),
    admin.from('payment_retries').delete().eq('business_id', companyId),
    admin.from('recurring_plans').delete().eq('business_id', companyId),
    admin.from('invoices').delete().eq('business_id', companyId),
    admin.from('payments').delete().eq('business_id', companyId),
    admin.from('team_members').delete().eq('business_id', companyId),
    admin.from('invite_tokens').delete().eq('business_id', companyId),
    admin.from('auth_tokens').delete().eq('business_id', companyId),
    admin.from('services').delete().eq('business_id', companyId),
    admin.from('customers').delete().eq('business_id', companyId),
  ])

  const { error: deleteError } = await admin.from('service_companies').delete().eq('id', companyId)
  if (deleteError) throw new Error(deleteError.message)
}

export async function GET() {
  const auth = await requireAdmin()
  if (!auth.ok) return auth.response
  return NextResponse.json({ error: 'Use the owner admin pages to view businesses.' }, { status: 405 })
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAdmin()
    if (!auth.ok) return auth.response

    const body = await request.json()
    const { action, companyId, confirmName } = body as {
      action?: string
      companyId?: string
      confirmName?: string
    }

    if (!action || !companyId) {
      return NextResponse.json({ error: 'action and companyId are required' }, { status: 400 })
    }

    if (action !== 'deleteCompany') {
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
    }

    const admin = createAdminClient()
    const { data: company, error: companyError } = await admin
      .from('service_companies')
      .select(
        'id, name, company_name, plan, subscription_status, stripe_subscription_id, pro_current_period_end, stripe_account_id',
      )
      .eq('id', companyId)
      .maybeSingle()

    if (companyError) {
      return NextResponse.json({ error: companyError.message }, { status: 500 })
    }
    if (!company) {
      return NextResponse.json({ error: 'Business not found' }, { status: 404 })
    }

    const displayName = businessDisplayName(company as AdminCompany)
    if (!namesMatchForDelete(confirmName, displayName)) {
      return NextResponse.json(
        { error: 'Type the business name exactly to confirm deletion.' },
        { status: 400 },
      )
    }

    const payments = await fetchAll<AdminPayment>((from, to) =>
      admin
        .from('payments')
        .select('id, business_id, amount, payment_status, stripe_charge_id')
        .eq('business_id', companyId)
        .range(from, to),
    )

    let deposits: AdminQuoteDeposit[] = []
    try {
      deposits = await fetchAll<AdminQuoteDeposit>((from, to) =>
        admin
          .from('quotes')
          .select('id, business_id, deposit_cents, deposit_status, deposit_payment_intent_id')
          .eq('business_id', companyId)
          .range(from, to),
      )
    } catch {
      deposits = []
    }

    const blockers = deleteBlockers({
      company: company as AdminCompany,
      payments,
      deposits,
    })
    if (blockers.length > 0) {
      return NextResponse.json({ error: blockers[0], blockers }, { status: 409 })
    }

    await deleteBusinessRows(admin, companyId)
    return NextResponse.json({ success: true, message: 'Business deleted permanently' })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 })
  }
}
