import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireBusinessMember } from '@/lib/auth'
import { assertCanAddCustomers, countBusinessCustomers, getCompanyPlan } from '@/lib/company'
import { canAddCustomers, remainingCustomerSlots } from '@/lib/pro'
import { validateCustomerContact } from '@/lib/customer-contact'

type ImportRow = {
  full_name?: string
  phone?: string
  email?: string
  address?: string
}

export async function POST(request: Request) {
  try {
    const auth = await requireBusinessMember()
    if (!auth.ok) return auth.response

    const body = await request.json()
    const rows = Array.isArray(body.rows) ? (body.rows as ImportRow[]) : []
    if (rows.length === 0) {
      return NextResponse.json({ error: 'No customers to import' }, { status: 400 })
    }

    const company = await getCompanyPlan(auth.membership.businessId)
    if (!company) {
      return NextResponse.json({ error: 'Business not found' }, { status: 403 })
    }

    const currentCount = await countBusinessCustomers(auth.membership.businessId)
    const remaining = remainingCustomerSlots(company, currentCount)
    const allowed = remaining == null ? rows.length : Math.min(rows.length, remaining)

    if (allowed <= 0) {
      const cap = await assertCanAddCustomers(auth.membership, 1)
      if (!cap.ok) return cap.response
    }

    const admin = createAdminClient()
    let success = 0
    let skipped = 0
    let blockedByCap = 0

    for (const [index, row] of rows.entries()) {
      const fullName = String(row.full_name || '').trim()
      const contact = validateCustomerContact({ email: row.email, phone: row.phone })
      if (!fullName || !contact.ok) {
        skipped++
        continue
      }

      if (!canAddCustomers(company, currentCount + success, 1) || index >= allowed && remaining != null) {
        blockedByCap++
        skipped++
        continue
      }

      const { error } = await admin.from('customers').insert({
        business_id: auth.membership.businessId,
        full_name: fullName,
        phone: contact.phone,
        email: contact.email,
        address: row.address || null,
        card_status: 'not_required',
        payment_method: 'cash_check',
      })

      if (error) {
        skipped++
        if (String(error.message || '').includes('FREE_CUSTOMER_CAP')) blockedByCap++
      } else {
        success++
      }
    }

    return NextResponse.json({
      success: true,
      imported: success,
      skipped,
      blockedByCap,
      upgradeRequired: blockedByCap > 0,
      message:
        blockedByCap > 0
          ? 'The Free plan includes 10 customers. Upgrade to Servaia Pro to import the rest.'
          : undefined,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Import failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
