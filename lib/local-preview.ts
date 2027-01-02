export function localPreviewEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' && (
    process.env.LOCAL_FAKE_DATA === '1' || process.env.NEXT_PUBLIC_LOCAL_FAKE_DATA === '1'
  )
}

export const PREVIEW_USER = {
  id: 'user-fake-owner',
  email: 'pat.fake@example.test',
}

export const PREVIEW_BUSINESS_ID = 'biz-fake-lawn'

type Row = Record<string, any>

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

function store(): Record<string, Row[]> {
  const g = globalThis as any
  if (!g.__servaiaPreview) {
    g.__servaiaPreview = seed()
  }
  const db = g.__servaiaPreview as Record<string, Row[]>
  const fresh = seed()
  if (!db.invite_tokens?.some((row) => row.token === 'preview-invite')) {
    db.invite_tokens = [...(db.invite_tokens || []), ...fresh.invite_tokens]
  }
  for (const [table, rows] of Object.entries(fresh)) {
    if (g.__servaiaPreviewHoldEmpty && ['customers', 'payments', 'quotes', 'visit_series'].includes(table)) continue
    if (!db[table]?.length) db[table] = rows
  }
  const company = (db.service_companies || []).find((row) => row.id === PREVIEW_BUSINESS_ID)
  const seededCompany = fresh.service_companies.find((row) => row.id === PREVIEW_BUSINESS_ID)
  if (company && seededCompany && !g.__servaiaPreviewHoldEmpty) {
    for (const [key, value] of Object.entries(seededCompany)) {
      if (company[key] == null) company[key] = value
    }
  }
  const nyToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  for (const job of db.payments || []) {
    if (!['job-today-joe', 'job-today-sam'].includes(job.id) || job.job_status !== 'scheduled') continue
    if (String(job.scheduled_for || '').startsWith(nyToday)) continue
    const time = String(job.scheduled_for || '').slice(10) || 'T13:00:00.000Z'
    job.scheduled_for = `${nyToday}${time}`
    job.created_at = `${nyToday}T12:00:00.000Z`
  }
  const paidCard = (db.payments || []).find((row) => row.id === 'job-paid-card')
  if (paidCard && !paidCard.stripe_charge_id) paidCard.stripe_charge_id = 'pi_fake_paid_card'
  if (paidCard && paidCard.tip_amount == null) {
    paidCard.tip_amount = 10
    paidCard.tip_crew_member = 'Casey Crew'
  }
  if (!g.__servaiaPreviewHoldEmpty && !(db.payments || []).some((row) => row.id === 'job-cancelled-fee')) {
    const cancelled = fresh.payments.find((row) => row.id === 'job-cancelled-fee')
    if (cancelled) db.payments = [...(db.payments || []), cancelled]
  }
  const joeToday = (db.payments || []).find((row) => row.id === 'job-today-joe')
  if (joeToday && !joeToday.series_id) {
    joeToday.series_id = 'series-joe-weekly'
    joeToday.occurrence_date = String(joeToday.scheduled_for || '').slice(0, 10)
  }
  if (!g.__servaiaPreviewHoldEmpty && !(db.visit_series || []).some((row) => row.id === 'series-joe-weekly')) {
    db.visit_series = [...(db.visit_series || []), ...(fresh.visit_series || [])]
  }
  if (!g.__servaiaPreviewHoldEmpty && !(db.payments || []).some((row) => row.id === 'job-quote-visit')) {
    const quoteJob = fresh.payments.find((row) => row.id === 'job-quote-visit')
    if (quoteJob) db.payments = [...(db.payments || []), quoteJob]
  }
  if (!g.__servaiaPreviewHoldEmpty && !(db.quotes || []).some((row) => row.id === 'quote-approved')) {
    db.quotes = [...(db.quotes || []), ...(fresh.quotes || [])]
  }
  if (!(db.owner_activity || []).some((row) => row.id === 'act-paid')) {
    db.owner_activity = [...(db.owner_activity || []), ...(fresh.owner_activity || [])]
  }
  if (!g.__servaiaPreviewHoldEmpty && !(db.payments || []).some((row) => row.id === 'job-tip-demo')) {
    const demo = fresh.payments.find((row) => row.id === 'job-tip-demo')
    if (demo) db.payments = [...(db.payments || []), demo]
  } else if (!g.__servaiaPreviewHoldEmpty) {
    const demo = (db.payments || []).find((row) => row.id === 'job-tip-demo')
    if (demo) {
      demo.completed_at = '2026-11-16T16:00:00.000Z'
      demo.created_at = '2026-11-16T16:00:00.000Z'
      demo.tip_amount = 0
    }
  }
  const owner = (db.team_members || []).find((row) => row.id === 'tm-owner')
  const seededOwner = fresh.team_members.find((row) => row.id === 'tm-owner')
  if (!g.__servaiaPreviewHoldEmpty && owner?.service_companies && seededOwner?.service_companies) {
    for (const [key, value] of Object.entries(seededOwner.service_companies)) {
      if (owner.service_companies[key] == null) owner.service_companies[key] = value
    }
  }
  return db
}

function seed(): Record<string, Row[]> {
  return {
    team_members: [
      {
        id: 'tm-owner',
        user_id: PREVIEW_USER.id,
        business_id: PREVIEW_BUSINESS_ID,
        full_name: 'Pat Fakeowner',
        email: PREVIEW_USER.email,
        role: 'owner',
        active: true,
        service_companies: {
          id: PREVIEW_BUSINESS_ID,
          name: 'FAKE Maple Street Lawn',
          company_name: 'FAKE Maple Street Lawn',
          logo_url: null,
          trade: 'landscaping',
          stripe_connect_status: 'active',
          stripe_account_id: 'acct_fake',
          plan: 'pro',
          subscription_status: 'active',
          onboarding_dismissed: false,
          timezone: 'America/New_York',
          allow_crew_price_edits: false,
          referral_code: 'MAPLE1',
          tips_enabled: true,
          tip_percents: [15, 20, 25],
          cancellation_fee_enabled: true,
          cancellation_fee_type: 'flat',
          cancellation_fee_amount: 40,
          cancellation_notice_hours: 24,
        },
      },
      {
        id: 'tm-crew',
        user_id: 'user-fake-crew',
        business_id: PREVIEW_BUSINESS_ID,
        full_name: 'Casey Crew',
        email: 'casey.fake@example.test',
        role: 'tech',
        active: true,
      },
    ],
    service_companies: [
      {
        id: PREVIEW_BUSINESS_ID,
        name: 'FAKE Maple Street Lawn',
        company_name: 'FAKE Maple Street Lawn',
        stripe_connect_status: 'active',
        stripe_account_id: 'acct_fake',
        onboarding_dismissed: false,
        timezone: 'America/New_York',
        plan: 'pro',
        subscription_status: 'active',
        tax_enabled: false,
        allow_crew_price_edits: false,
        payment_notice: 'daily',
        owner_email: 'pat.fake@example.test',
        owner_phone: '555-0199',
        owner_id: PREVIEW_USER.id,
        referral_code: 'MAPLE1',
        tips_enabled: true,
        tip_percents: [15, 20, 25],
        day_before_reminders: true,
        sms_reminders_enabled: false,
        on_the_way_enabled: true,
        cancellation_fee_enabled: true,
        cancellation_fee_type: 'flat',
        cancellation_fee_amount: 40,
        cancellation_notice_hours: 24,
      },
      {
        id: 'biz-fake-referred',
        name: 'FAKE River Clean',
        company_name: 'FAKE River Clean',
        owner_email: 'river.fake@example.test',
        plan: 'free',
        subscription_status: 'active',
      },
    ],
    services: [
      { id: 'svc-mow', business_id: PREVIEW_BUSINESS_ID, name: 'Mow', emoji: '', unit: 'visit', default_price: 50, active: true, sort_order: 0 },
      { id: 'svc-edge', business_id: PREVIEW_BUSINESS_ID, name: 'Edge', emoji: '', unit: 'visit', default_price: 20, active: true, sort_order: 1 },
    ],
    customers: [
      {
        id: 'cust-joe',
        business_id: PREVIEW_BUSINESS_ID,
        full_name: 'Joe Fake',
        name: 'Joe Fake',
        phone: '555-0100',
        email: 'joe.fake@example.test',
        address: '10 Maple Street',
        card_status: 'active',
        card_brand: 'visa',
        card_last4: '4242',
        payment_method: 'card',
        stripe_customer_id: 'cus_fake_joe',
        stripe_payment_method: 'pm_fake_joe',
        created_at: '2026-12-01T12:00:00.000Z',
      },
      {
        id: 'cust-sam',
        business_id: PREVIEW_BUSINESS_ID,
        full_name: 'Sam Fake',
        name: 'Sam Fake',
        phone: '555-0101',
        email: 'sam.fake@example.test',
        address: '22 Oak Street',
        card_status: 'pending',
        payment_method: 'card',
        card_link_sent_at: '2026-12-20T12:05:00.000Z',
        card_link_email: 'sam.fake@example.test',
        created_at: '2026-12-20T12:00:00.000Z',
      },
      {
        id: 'cust-cash',
        business_id: PREVIEW_BUSINESS_ID,
        full_name: 'Riley Cash',
        name: 'Riley Cash',
        phone: '555-0102',
        address: '8 Pine Street',
        card_status: 'not_required',
        payment_method: 'cash_check',
        created_at: '2026-11-01T12:00:00.000Z',
      },
      { id: 'cust-alex', business_id: PREVIEW_BUSINESS_ID, full_name: 'Alex Fake', name: 'Alex Fake', phone: '555-0103', payment_method: 'cash_check', card_status: 'not_required', created_at: '2026-12-02T12:00:00.000Z' },
      { id: 'cust-blair', business_id: PREVIEW_BUSINESS_ID, full_name: 'Blair Fake', name: 'Blair Fake', phone: '555-0104', payment_method: 'cash_check', card_status: 'not_required', created_at: '2026-12-03T12:00:00.000Z' },
      { id: 'cust-drew', business_id: PREVIEW_BUSINESS_ID, full_name: 'Drew Fake', name: 'Drew Fake', phone: '555-0105', payment_method: 'cash_check', card_status: 'not_required', created_at: '2026-12-04T12:00:00.000Z' },
      { id: 'cust-eden', business_id: PREVIEW_BUSINESS_ID, full_name: 'Eden Fake', name: 'Eden Fake', phone: '555-0106', payment_method: 'cash_check', card_status: 'not_required', created_at: '2026-12-05T12:00:00.000Z' },
    ],
    customer_services: [
      { id: 'cs-joe-mow', customer_id: 'cust-joe', service_id: 'svc-mow', price: 50 },
      { id: 'cs-sam-mow', customer_id: 'cust-sam', service_id: 'svc-mow', price: 100 },
    ],
    payments: [
      {
        id: 'job-today-joe',
        business_id: PREVIEW_BUSINESS_ID,
        customer_id: 'cust-joe',
        amount: 50,
        amount_received: 0,
        payment_status: 'pending',
        job_status: 'scheduled',
        scheduled_for: `${today}T13:00:00.000Z`,
        series_id: 'series-joe-weekly',
        occurrence_date: today,
        assigned_to: 'Casey Crew',
        crew_member: null,
        created_at: `${today}T12:00:00.000Z`,
        customers: { id: 'cust-joe', full_name: 'Joe Fake', name: 'Joe Fake', phone: '555-0100', address: '10 Maple Street', card_status: 'active', payment_method: 'card' },
        job_services: [{ name: 'Mow', price_charged: 50 }],
      },
      {
        id: 'job-today-sam',
        business_id: PREVIEW_BUSINESS_ID,
        customer_id: 'cust-sam',
        amount: 100,
        amount_received: 0,
        payment_status: 'pending',
        job_status: 'scheduled',
        scheduled_for: `${today}T15:00:00.000Z`,
        assigned_to: 'Casey Crew',
        customers: { id: 'cust-sam', full_name: 'Sam Fake', name: 'Sam Fake', phone: '555-0101', address: '22 Oak Street', card_status: 'pending', payment_method: 'card' },
        job_services: [{ name: 'Mow', price_charged: 100 }],
      },
      {
        id: 'job-cash-unpaid',
        business_id: PREVIEW_BUSINESS_ID,
        customer_id: 'cust-cash',
        amount: 40,
        amount_received: 40,
        payment_status: 'paid',
        paid_method: 'cash',
        paid_at: '2026-12-28T16:00:00.000Z',
        paid_by_name: 'Pat Fakeowner',
        job_status: 'completed',
        completed_at: '2026-12-28T16:00:00.000Z',
        created_at: '2026-12-28T16:00:00.000Z',
        customers: { id: 'cust-cash', full_name: 'Riley Cash', payment_method: 'cash_check' },
        job_services: [{ name: 'Mow', price_charged: 40 }],
      },
      {
        id: 'job-paid-card',
        business_id: PREVIEW_BUSINESS_ID,
        customer_id: 'cust-joe',
        amount: 50,
        amount_received: 50,
        payment_status: 'charged',
        job_status: 'completed',
        completed_at: '2026-12-15T16:00:00.000Z',
        created_at: '2026-12-15T16:00:00.000Z',
        payment_method_type: 'card',
        stripe_charge_id: 'pi_fake_paid_card',
        tip_amount: 10,
        tip_crew_member: 'Casey Crew',
        customers: { id: 'cust-joe', full_name: 'Joe Fake', payment_method: 'card' },
        job_services: [{ name: 'Mow', price_charged: 50 }],
      },
      {
        id: 'job-quote-visit',
        business_id: PREVIEW_BUSINESS_ID,
        customer_id: 'cust-joe',
        quote_id: 'quote-approved',
        amount: 50,
        payment_status: 'pending',
        job_status: 'scheduled',
        scheduled_for: null,
        customers: { id: 'cust-joe', full_name: 'Joe Fake', payment_method: 'card' },
        job_services: [{ name: 'Mow', price_charged: 50, service_id: 'svc-mow' }],
      },
      {
        id: 'job-tip-demo',
        business_id: PREVIEW_BUSINESS_ID,
        customer_id: 'cust-joe',
        amount: 50,
        amount_received: 50,
        payment_status: 'charged',
        job_status: 'completed',
        completed_at: '2026-11-16T16:00:00.000Z',
        created_at: '2026-11-16T16:00:00.000Z',
        payment_method_type: 'card',
        customers: { id: 'cust-joe', full_name: 'Joe Fake', payment_method: 'card' },
        job_services: [{ name: 'Mow', price_charged: 50 }],
      },
      {
        id: 'job-cancelled-fee',
        business_id: PREVIEW_BUSINESS_ID,
        customer_id: 'cust-joe',
        amount: 80,
        amount_received: 0,
        payment_status: 'unpaid',
        job_status: 'cancelled',
        cancelled_at: '2026-12-18T16:00:00.000Z',
        completed_at: '2026-12-18T16:00:00.000Z',
        created_at: '2026-12-18T16:00:00.000Z',
        cancellation_fee_amount: 40,
        cancellation_fee_status: 'charged',
        customers: { id: 'cust-joe', full_name: 'Joe Fake', payment_method: 'card' },
        job_services: [{ name: 'Mow', price_charged: 80 }],
      },
      {
        id: 'job-refund',
        business_id: PREVIEW_BUSINESS_ID,
        customer_id: 'cust-joe',
        amount: 20,
        amount_received: 20,
        amount_refunded: 20,
        refunded_at: '2026-12-10T18:00:00.000Z',
        payment_status: 'refunded',
        job_status: 'completed',
        completed_at: '2026-12-10T16:00:00.000Z',
        created_at: '2026-12-10T16:00:00.000Z',
        customers: { id: 'cust-joe', full_name: 'Joe Fake', payment_method: 'card' },
        job_services: [{ name: 'Edge', price_charged: 20 }],
      },
      {
        id: 'job-review',
        business_id: PREVIEW_BUSINESS_ID,
        customer_id: 'cust-cash',
        amount: 35,
        amount_received: 0,
        payment_status: 'needs_review',
        job_status: 'completed',
        completed_at: '2026-12-05T16:00:00.000Z',
        created_at: '2026-12-05T16:00:00.000Z',
        customers: { id: 'cust-cash', full_name: 'Riley Cash', payment_method: 'cash_check' },
        job_services: [{ name: 'Mow', price_charged: 35 }],
      },
    ],
    invoices: [],
    recurring_plans: [
      {
        id: 'plan-joe',
        business_id: PREVIEW_BUSINESS_ID,
        customer_id: 'cust-joe',
        description: 'Weekly mow',
        amount_cents: 5000,
        frequency: 'weekly',
        status: 'active',
        start_date: '2026-12-01',
        next_charge_date: '2027-01-05',
        customers: { full_name: 'Joe Fake' },
      },
    ],
    price_change_batches: [],
    price_change_items: [],
    quickbooks_exports: [],
    offline_payment_events: [],
    invite_tokens: [
      {
        token: 'preview-invite',
        business_id: PREVIEW_BUSINESS_ID,
        role: 'tech',
        email: 'newcrew.fake@example.test',
        phone: null,
        expires_at: '2027-12-31T00:00:00.000Z',
        used: false,
      },
    ],
    auth_tokens: [
      {
        token: 'preview-save-card',
        customer_id: 'cust-sam',
        expires_at: '2027-12-31T00:00:00.000Z',
        used: false,
      },
    ],
    job_pay_tokens: [
      {
        token: 'preview-card',
        business_id: PREVIEW_BUSINESS_ID,
        customer_id: 'cust-sam',
        job_id: 'job-today-sam',
        expires_at: '2027-12-31T00:00:00.000Z',
        used_at: null,
      },
    ],
    referrals: [
      {
        id: 'ref-preview-1',
        referrer_business_id: PREVIEW_BUSINESS_ID,
        referred_business_id: 'biz-fake-referred',
        code: 'MAPLE1',
        status: 'rewarded',
        reward_applied_at: '2026-12-20T16:00:00.000Z',
      },
    ],
    quotes: [
      {
        id: 'quote-sent-preview',
        business_id: PREVIEW_BUSINESS_ID,
        customer_id: 'cust-sam',
        status: 'sent',
        token: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        token_expires_at: '2027-12-31T00:00:00.000Z',
        total_cents: 10000,
        deposit_cents: 0,
        deposit_status: 'none',
        notes: 'Sample quote for text opt-in.',
        customers: { id: 'cust-sam', full_name: 'Sam Fake', name: 'Sam Fake', phone: '555-0101', email: 'sam.fake@example.test', business_id: PREVIEW_BUSINESS_ID, card_status: 'pending' },
        quote_line_items: [{ id: 'qli-preview', description: 'Mow', quantity: 1, unit_price_cents: 10000 }],
      },
      {
        id: 'quote-approved',
        business_id: PREVIEW_BUSINESS_ID,
        customer_id: 'cust-joe',
        status: 'approved',
        total_cents: 5000,
        deposit_cents: 0,
        deposit_status: 'none',
        job_id: 'job-quote-visit',
        customers: { id: 'cust-joe', full_name: 'Joe Fake', name: 'Joe Fake' },
        quote_line_items: [{ id: 'qli-1', description: 'Mow', quantity: 1, unit_price_cents: 5000 }],
      },
    ],
    visit_series: [
      {
        id: 'series-joe-weekly',
        business_id: PREVIEW_BUSINESS_ID,
        customer_id: 'cust-joe',
        frequency: 'weekly',
        start_date: today,
        time_local: '08:00',
        status: 'active',
        services: [{ serviceId: 'svc-mow', name: 'Mow', price: 50 }],
      },
    ],
    visit_messages: [],
    sms_usage_monthly: [],
    job_tips: [],
    tip_tokens: [],
    receipt_deliveries: [],
    owner_activity: [
      { id: 'act-paid', business_id: PREVIEW_BUSINESS_ID, kind: 'paid', label: 'Payment received', amount: 50, created_at: '2026-12-15T16:00:00.000Z' },
      { id: 'act-payouts', business_id: PREVIEW_BUSINESS_ID, kind: 'payouts_needed', label: 'A crew member finished a job, but payouts are not ready. The job is saved and unpaid.', amount: 0, created_at: '2026-12-30T16:00:00.000Z' },
    ],
    owner_notice_log: [],
  }
}

function match(row: Row, filters: Array<{ op: string; key: string; value: any }>) {
  return filters.every((filter) => {
    const value = row[filter.key]
    if (filter.op === 'eq') return value === filter.value
    if (filter.op === 'neq') return value !== filter.value
    if (filter.op === 'in') return (filter.value || []).includes(value)
    if (filter.op === 'gte') return String(value || '') >= String(filter.value)
    if (filter.op === 'lte') return String(value || '') <= String(filter.value)
    if (filter.op === 'lt') return String(value || '') < String(filter.value)
    if (filter.op === 'gt') return String(value || '') > String(filter.value)
    if (filter.op === 'is') return filter.value == null ? value == null : value === filter.value
    return true
  })
}

class Query {
  table: string
  filters: Array<{ op: string; key: string; value: any }> = []
  orderKey: string | null = null
  ascending = true
  limitCount: number | null = null
  rangeFrom: number | null = null
  rangeTo: number | null = null
  mode: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select'
  payload: any = null
  wantSingle = false
  wantMaybe = false
  columns = ''
  duplicateError: string | null = null

  constructor(table: string) {
    this.table = table
  }

  select(columns?: string) { this.columns = columns || ''; return this }
  eq(key: string, value: any) { this.filters.push({ op: 'eq', key, value }); return this }
  in(key: string, value: any) { this.filters.push({ op: 'in', key, value }); return this }
  neq(key: string, value: any) { this.filters.push({ op: 'neq', key, value }); return this }
  gte(key: string, value: any) { this.filters.push({ op: 'gte', key, value }); return this }
  lte(key: string, value: any) { this.filters.push({ op: 'lte', key, value }); return this }
  lt(key: string, value: any) { this.filters.push({ op: 'lt', key, value }); return this }
  gt(key: string, value: any) { this.filters.push({ op: 'gt', key, value }); return this }
  is(key: string, value: any) { this.filters.push({ op: 'is', key, value }); return this }
  order(key: string, opts?: { ascending?: boolean }) { this.orderKey = key; this.ascending = opts?.ascending !== false; return this }
  limit(count: number) { this.limitCount = count; return this }
  range(from: number, to: number) { this.rangeFrom = from; this.rangeTo = to; return this }
  insert(payload: any) { this.mode = 'insert'; this.payload = payload; return this }
  update(payload: any) { this.mode = 'update'; this.payload = payload; return this }
  delete() { this.mode = 'delete'; return this }
  upsert(payload: any) { this.mode = 'upsert'; this.payload = payload; return this }
  single() { this.wantSingle = true; return this.then() }
  maybeSingle() { this.wantMaybe = true; return this.then() }

  then(resolve?: any, reject?: any) {
    return this.execute().then(resolve, reject)
  }

  withJoins(row: Row, db: Record<string, Row[]>) {
    const next = { ...row }
    if (this.table === 'customers' && this.columns.includes('service_companies') && !next.service_companies && next.business_id) {
      next.service_companies = (db.service_companies || []).find((company) => company.id === next.business_id) || null
    }
    if (this.table === 'team_members' && this.columns.includes('service_companies') && !next.service_companies && next.business_id) {
      next.service_companies = (db.service_companies || []).find((company) => company.id === next.business_id) || null
    }
    if (this.table === 'quotes' && this.columns.includes('service_companies') && !next.service_companies && next.business_id) {
      next.service_companies = (db.service_companies || []).find((company) => company.id === next.business_id) || null
    }
    if (this.table !== 'payments') return next
    if (this.columns.includes('customers') && next.customer_id) {
      const full = (db.customers || []).find((customer) => customer.id === next.customer_id)
      if (full) next.customers = { ...(next.customers || {}), ...full }
    }
    if (this.columns.includes('job_services') && !next.job_services) {
      next.job_services = (db.job_services || []).filter((line) => line.job_id === next.id)
    }
    return next
  }

  async execute() {
    const db = store()
    if (!db[this.table]) db[this.table] = []
    const rows = db[this.table]

    if (this.mode === 'insert' || this.mode === 'upsert') {
      const incoming = Array.isArray(this.payload) ? this.payload : [this.payload]
      const saved = incoming.map((row) => {
        const next = { id: row.id || `${this.table}-${Math.random().toString(16).slice(2)}`, ...row }
        if (this.mode === 'upsert' && this.table === 'sms_usage_monthly') {
          const idx = rows.findIndex((item) => item.business_id === next.business_id && item.month === next.month)
          if (idx >= 0) {
            rows[idx] = { ...rows[idx], ...next }
            return rows[idx]
          }
        }
        if (this.mode === 'upsert' && this.table === 'customer_services') {
          const idx = rows.findIndex((item) => item.customer_id === next.customer_id && item.service_id === next.service_id)
          if (idx >= 0) {
            rows[idx] = { ...rows[idx], ...next }
            return rows[idx]
          }
        }
        if (this.table === 'visit_messages') {
          const duplicate = rows.find((item) => item.payment_id === next.payment_id && item.kind === next.kind)
          if (duplicate) {
            this.duplicateError = 'duplicate visit message'
            return null
          }
        }
        if (this.table === 'payments' && next.series_id && next.occurrence_date) {
          const duplicate = rows.find((item) => item.series_id === next.series_id && item.occurrence_date === next.occurrence_date)
          if (duplicate) {
            this.duplicateError = 'duplicate series visit'
            return null
          }
        }
        if (this.table === 'customers' && next.create_request_id) {
          const duplicate = rows.find((item) => item.business_id === next.business_id && item.create_request_id === next.create_request_id)
          if (duplicate) {
            this.duplicateError = 'duplicate customer create request'
            return null
          }
        }
        rows.push(next)
        return next
      })
      if (this.duplicateError) return { data: null, error: { message: this.duplicateError } }
      const data = this.wantSingle || this.wantMaybe ? saved[0] : saved
      return { data, error: null }
    }

    if (this.mode === 'update') {
      const updated: Row[] = []
      for (let i = 0; i < rows.length; i += 1) {
        if (!match(rows[i], this.filters)) continue
        rows[i] = { ...rows[i], ...this.payload }
        updated.push(rows[i])
      }
      const data = this.wantSingle || this.wantMaybe ? updated[0] || null : updated
      return { data, error: null }
    }

    if (this.mode === 'delete') {
      db[this.table] = rows.filter((row) => !match(row, this.filters))
      return { data: null, error: null }
    }

    let result = rows.filter((row) => match(row, this.filters)).map((row) => this.withJoins(row, db))
    if (this.orderKey) {
      result = [...result].sort((a, b) => {
        const left = String(a[this.orderKey!] || '')
        const right = String(b[this.orderKey!] || '')
        return this.ascending ? left.localeCompare(right) : right.localeCompare(left)
      })
    }
    if (this.rangeFrom != null && this.rangeTo != null) result = result.slice(this.rangeFrom, this.rangeTo + 1)
    if (this.limitCount != null) result = result.slice(0, this.limitCount)
    if (this.wantSingle || this.wantMaybe) return { data: result[0] || null, error: result[0] ? null : (this.wantSingle ? { message: 'not found' } : null) }
    return { data: result, error: null }
  }
}

let previewClient: ReturnType<typeof buildPreviewClient> | null = null

export function createPreviewClient() {
  if (!previewClient) previewClient = buildPreviewClient()
  return previewClient
}

function buildPreviewClient() {
  return {
    auth: {
      async getUser() {
        return { data: { user: await currentPreviewUser() }, error: null }
      },
      async signOut() {
        return { error: null }
      },
      async signInWithPassword() {
        return { data: { user: await currentPreviewUser() }, error: null }
      },
      async signUp() {
        return { data: { user: await currentPreviewUser() }, error: null }
      },
    },
    from(table: string) {
      return new Query(table)
    },
    async rpc(name: string, args: any) {
      const db = store()
      if (name === 'apply_price_raise') {
        const existing = db.price_change_batches.find((row) => row.request_id === args.p_request_id)
        if (existing) return { data: existing.id, error: null }
        const batchId = `batch-${args.p_request_id}`
        db.price_change_batches.push({ id: batchId, business_id: args.p_business_id, request_id: args.p_request_id, status: 'applied' })
        const apply = (oldPrice: number) => {
          const next = args.p_kind === 'percent' ? oldPrice * (1 + Number(args.p_value) / 100) : oldPrice + Number(args.p_value)
          if (args.p_rounding === 'nearest_dollar') return Math.max(0, Math.round(next))
          if (args.p_rounding === 'nearest_five') return Math.max(0, Math.round(next / 5) * 5)
          return Math.max(0, Math.round(next * 100) / 100)
        }
        if (args.p_scope === 'defaults' || args.p_scope === 'both') {
          for (const service of db.services) {
            if (args.p_service_ids && !args.p_service_ids.includes(service.id)) continue
            const oldPrice = Number(service.default_price)
            const newPrice = apply(oldPrice)
            service.default_price = newPrice
            db.price_change_items.push({ batch_id: batchId, target_kind: 'default', service_id: service.id, old_price: oldPrice, new_price: newPrice })
          }
        }
        if (args.p_scope === 'customers' || args.p_scope === 'both') {
          for (const row of db.customer_services) {
            if (args.p_service_ids && !args.p_service_ids.includes(row.service_id)) continue
            const oldPrice = Number(row.price)
            const newPrice = apply(oldPrice)
            row.price = newPrice
            db.price_change_items.push({ batch_id: batchId, target_kind: 'customer', customer_id: row.customer_id, service_id: row.service_id, old_price: oldPrice, new_price: newPrice })
          }
        }
        return { data: batchId, error: null }
      }
      if (name === 'undo_price_raise') {
        const items = db.price_change_items.filter((row) => row.batch_id === args.p_batch_id)
        for (const item of items) {
          if (item.target_kind === 'default') {
            const service = db.services.find((row) => row.id === item.service_id)
            if (service && Number(service.default_price) === Number(item.new_price)) service.default_price = item.old_price
          }
          if (item.target_kind === 'customer') {
            const row = db.customer_services.find((entry) => entry.customer_id === item.customer_id && entry.service_id === item.service_id)
            if (row && Number(row.price) === Number(item.new_price)) row.price = item.old_price
          }
        }
        const batch = db.price_change_batches.find((row) => row.id === args.p_batch_id)
        if (batch) batch.status = 'undone'
        return { data: items.length, error: null }
      }
      return { data: null, error: { message: 'unknown rpc' } }
    },
    storage: {
      from() {
        return {
          getPublicUrl() {
            return { data: { publicUrl: '' } }
          },
        }
      },
    },
  }
}

export function previewUserFromCookie(id?: string | null, email?: string | null) {
  if (id) return { id, email: email || `${id}@example.test` }
  return PREVIEW_USER
}

export async function currentPreviewUser() {
  try {
    const { cookies } = await import('next/headers')
    const store = await cookies()
    return previewUserFromCookie(
      store.get('servaia_preview_uid')?.value,
      store.get('servaia_preview_email')?.value,
    )
  } catch {
    return PREVIEW_USER
  }
}

export function applyPreviewOnboardingState(state: 'empty' | 'partial' | 'complete' | 'reset') {
  const db = store()
  const g = globalThis as any
  if (!g.__servaiaPreviewSeed) {
    g.__servaiaPreviewSeed = JSON.parse(JSON.stringify({
      customers: db.customers,
      payments: db.payments,
      quotes: db.quotes,
      visit_series: db.visit_series,
      service_companies: db.service_companies,
      team_members: db.team_members,
    }))
  }
  const seedCopy = g.__servaiaPreviewSeed
  const restore = () => {
    db.customers = JSON.parse(JSON.stringify(seedCopy.customers))
    db.payments = JSON.parse(JSON.stringify(seedCopy.payments))
    db.quotes = JSON.parse(JSON.stringify(seedCopy.quotes))
    db.visit_series = JSON.parse(JSON.stringify(seedCopy.visit_series))
    db.service_companies = JSON.parse(JSON.stringify(seedCopy.service_companies))
    db.team_members = JSON.parse(JSON.stringify(seedCopy.team_members))
  }
  restore()
  g.__servaiaPreviewHoldEmpty = state === 'empty' || state === 'partial'
  const company = (db.service_companies || []).find((row) => row.id === PREVIEW_BUSINESS_ID)
  const memberCompany = (db.team_members || []).find((row) => row.id === 'tm-owner')?.service_companies
  const setCompany = (patch: Record<string, any>) => {
    if (company) Object.assign(company, patch)
    if (memberCompany) Object.assign(memberCompany, patch)
  }

  if (state === 'reset' || state === 'complete') {
    g.__servaiaPreviewHoldEmpty = false
    setCompany({ onboarding_dismissed: false, stripe_connect_status: 'active', stripe_account_id: 'acct_fake' })
    return { state: 'complete' }
  }

  if (state === 'empty') {
    db.customers = []
    db.payments = []
    db.quotes = []
    db.visit_series = []
    setCompany({
      onboarding_dismissed: false,
      stripe_connect_status: 'pending',
      stripe_account_id: null,
    })
    return { state }
  }

  db.customers = [
    {
      id: 'cust-new',
      business_id: PREVIEW_BUSINESS_ID,
      full_name: 'Jordan Preview',
      name: 'Jordan Preview',
      phone: null,
      email: 'jordan.preview@example.test',
      address: '4 Pine Street',
      card_status: 'pending',
      payment_method: 'card',
      card_link_sent_at: '2027-01-02T12:00:00.000Z',
      card_link_email: 'jordan.preview@example.test',
      created_at: '2027-01-02T12:00:00.000Z',
    },
  ]
  db.payments = []
  db.quotes = []
  db.visit_series = []
  setCompany({
    onboarding_dismissed: false,
    stripe_connect_status: 'active',
    stripe_account_id: 'acct_fake',
  })
  return { state }
}

export function previewMembership() {
  return {
    user: PREVIEW_USER,
    memberId: 'tm-owner',
    businessId: PREVIEW_BUSINESS_ID,
    role: 'owner' as const,
    fullName: 'Pat Fakeowner',
    email: PREVIEW_USER.email,
  }
}
