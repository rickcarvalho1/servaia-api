import { randomUUID } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireUser } from '@/lib/auth'
import {
  buildInviteTeamMemberRecord,
  buildOwnerCompanyRecord,
  buildOwnerTeamMemberRecord,
} from '@/lib/signup'
import { attributionToColumns, isMissingAttributionColumnError } from '@/lib/attribution'
import { attributionFromRequest, requestAdsOptedOut } from '@/lib/attribution-server'
import { clientIpFromHeaders, sendMetaCompleteRegistration } from '@/lib/meta-capi'

export async function POST(request: NextRequest) {
  const auth = await requireUser()
  if (!auth.ok) return auth.response

  const user = auth.user
  const email = (user.email || '').trim().toLowerCase()
  if (!email) {
    return NextResponse.json({ error: 'Signed-in user has no email' }, { status: 400 })
  }

  const body = await request.json()
  const admin = createAdminClient()

  const { data: existingMember } = await admin
    .from('team_members')
    .select('id, business_id, role, active')
    .eq('user_id', user.id)
    .eq('active', true)
    .maybeSingle()

  if (existingMember?.business_id) {
    return NextResponse.json({
      success: true,
      businessId: existingMember.business_id,
      alreadyOnboarded: true,
    })
  }

  if (body.inviteToken) {
    const { data: invite } = await admin
      .from('invite_tokens')
      .select('business_id, role, email, phone, expires_at, used, token')
      .eq('token', body.inviteToken)
      .maybeSingle()

    if (!invite) {
      return NextResponse.json({ error: 'Invalid invite link' }, { status: 400 })
    }
    if (invite.used) {
      return NextResponse.json({ error: 'This invite has already been used' }, { status: 400 })
    }
    if (new Date(invite.expires_at) < new Date()) {
      return NextResponse.json({ error: 'This invite has expired' }, { status: 400 })
    }
    if (invite.email && invite.email.trim().toLowerCase() !== email) {
      return NextResponse.json({ error: 'This invite was sent to a different email' }, { status: 403 })
    }

    const memberRecord = buildInviteTeamMemberRecord({
      userId: user.id,
      businessId: invite.business_id,
      email,
      fullName: body.ownerName || body.fullName || email,
      phone: body.phone,
      role: invite.role,
    })

    const { data: pendingMember } = await admin
      .from('team_members')
      .select('id')
      .eq('business_id', invite.business_id)
      .eq(invite.email ? 'email' : 'phone', invite.email || invite.phone || '')
      .maybeSingle()

    if (pendingMember) {
      const { error } = await admin
        .from('team_members')
        .update({
          user_id: user.id,
          full_name: memberRecord.full_name,
          phone: memberRecord.phone,
          active: true,
        })
        .eq('id', pendingMember.id)
      if (error) {
        return NextResponse.json({ error: 'Unable to join the team' }, { status: 500 })
      }
    } else {
      const { error } = await admin.from('team_members').insert(memberRecord)
      if (error) {
        return NextResponse.json({ error: 'Unable to join the team' }, { status: 500 })
      }
    }

    await admin
      .from('invite_tokens')
      .update({ used: true, used_at: new Date().toISOString() })
      .eq('token', body.inviteToken)

    return NextResponse.json({ success: true, businessId: invite.business_id, invited: true })
  }

  const companyName = String(body.companyName || body.bizName || '').trim()
  const ownerName = String(body.ownerName || '').trim()
  if (!companyName || !ownerName) {
    return NextResponse.json({ error: 'Company name and owner name are required' }, { status: 400 })
  }

  const companyRecord = buildOwnerCompanyRecord({
    userId: user.id,
    email,
    ownerName,
    phone: body.phone,
    companyName,
    trade: body.trade,
    industry: body.industry,
    trades: Array.isArray(body.trades) ? body.trades : null,
    timezone: body.timezone,
  })

  const conversionEventId = randomUUID()
  const attribution = attributionFromRequest(request, body.attribution)
  const attributionColumns = attributionToColumns(attribution, conversionEventId)

  let { data: company, error: companyError } = await admin
    .from('service_companies')
    .insert({ ...companyRecord, ...attributionColumns })
    .select('id')
    .single()

  if (companyError && isMissingAttributionColumnError(companyError.message)) {
    const retry = await admin
      .from('service_companies')
      .insert(companyRecord)
      .select('id')
      .single()
    company = retry.data
    companyError = retry.error
  }

  if (companyError || !company) {
    console.error('Company create error:', companyError)
    return NextResponse.json({ error: 'Unable to create your company record. Please try again.' }, { status: 500 })
  }

  const teamRecord = buildOwnerTeamMemberRecord(
    {
      userId: user.id,
      email,
      ownerName,
      phone: body.phone,
      companyName,
      trade: body.trade,
      industry: body.industry,
      trades: Array.isArray(body.trades) ? body.trades : null,
    },
    company.id,
  )

  const { error: memberError } = await admin.from('team_members').insert(teamRecord)
  if (memberError) {
    console.error('Team member create error:', memberError)
    await admin.from('service_companies').delete().eq('id', company.id)
    return NextResponse.json({ error: 'Unable to link your account to the business. Please try again.' }, { status: 500 })
  }

  const services = Array.isArray(body.services) ? body.services : []
  const serviceRows = services
    .filter((s: any) => s?.name?.trim() && Number(s.price) > 0)
    .map((s: any, i: number) => ({
      business_id: company.id,
      name: s.name,
      emoji: '',
      unit: s.unit || 'job',
      default_price: s.price,
      sort_order: i,
      active: true,
    }))

  if (serviceRows.length > 0) {
    await admin.from('services').insert(serviceRows)
  }

  const { localPreviewEnabled } = await import('@/lib/local-preview')
  if (localPreviewEnabled() && body.plan === 'pro') {
    await admin.from('service_companies').update({ plan: 'pro', subscription_status: 'active' }).eq('id', company.id)
  }

  const { attachReferral, ensureReferralCode } = await import('@/lib/referrals')
  await ensureReferralCode(company.id)
  if (body.referralCode) await attachReferral(company.id, body.referralCode)

  await sendMetaCompleteRegistration({
    eventId: conversionEventId,
    email,
    attribution,
    clientIp: clientIpFromHeaders(request.headers),
    userAgent: request.headers.get('user-agent'),
    eventSourceUrl: attribution.landing_page || request.headers.get('referer'),
    adsOptedOut: requestAdsOptedOut(request),
  })

  return NextResponse.json({
    success: true,
    businessId: company.id,
    plan: body.plan === 'pro' ? 'pro' : 'free',
    conversionEventId,
  })
}
