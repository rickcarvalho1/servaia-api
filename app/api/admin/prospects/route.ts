import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth'
import twilio from 'twilio'
import { outreachSchemaReady } from '@/lib/prospect-outreach-db'
import { canSendAutomatedSms, isTwilioOptOutError } from '@/lib/prospect-outreach'

function getTwilioClient() { return twilio(process.env.TWILIO_ACCOUNT_SID!, process.env.TWILIO_AUTH_TOKEN!) }
const TWILIO_FROM = process.env.TWILIO_PHONE_NUMBER!
const DAY0_MESSAGE = "Hi [firstName], it's Rick from Servaia. When you finish a job, do you collect payment on the spot or send an invoice later? Reply STOP to opt out."

function consentFields(consent: boolean, source: string) {
  if (!consent) {
    return {
      sms_consent: false,
      sms_consent_at: null,
      sms_consent_source: null,
    }
  }
  return {
    sms_consent: true,
    sms_consent_at: new Date().toISOString(),
    sms_consent_source: source,
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin()
  if (!auth.ok) return auth.response

  if (!(await outreachSchemaReady())) {
    return NextResponse.json({ error: 'Prospect consent migration has not been applied' }, { status: 503 })
  }

  const supabase = await createAdminClient()

  const body = await req.json()
  const { business_name, owner_name, phone, email, industry, notes, source } = body
  const smsConsent = body.sms_consent === true

  if (!business_name || !owner_name || !phone) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
  }

  const { data: prospect, error } = await supabase
    .from('prospects')
    .insert({
      business_name,
      owner_name,
      phone,
      email,
      industry,
      notes,
      source,
      status: 'New',
      sequence_active: true,
      sms_opted_out: false,
      email_unsubscribed: false,
      ...consentFields(smsConsent, 'admin_create'),
    })
    .select()
    .single()

  if (error || !prospect) {
    return NextResponse.json({ error: 'Failed to create prospect' }, { status: 500 })
  }

  const { prospectSmsEnabled } = await import('@/lib/sms-consent')
  const { smsIsEnabled } = await import('@/lib/visit-messages')
  if (!prospectSmsEnabled() || !smsIsEnabled()) {
    return NextResponse.json({ success: true, prospect, smsSent: false, smsSkipped: 'sms_off' })
  }

  if (!canSendAutomatedSms(prospect)) {
    return NextResponse.json({ success: true, prospect, smsSent: false, smsSkipped: 'no_consent' })
  }

  const firstName = owner_name.split(' ')[0]
  const day0Message = DAY0_MESSAGE.replace('[firstName]', firstName)

  try {
    await getTwilioClient().messages.create({
      body: day0Message,
      from: TWILIO_FROM,
      to: phone,
    })

    await supabase.from('sequence_log').insert({
      prospect_id: prospect.id,
      day: 0,
      type: 'sms',
      message: day0Message,
      sent_at: new Date().toISOString(),
      status: 'sent',
    })

    await supabase.from('prospects').update({ status: 'Contacted' }).eq('id', prospect.id)
  } catch (err) {
    console.error('Day 0 SMS failed:', err)
    if (isTwilioOptOutError(err)) {
      await supabase.from('prospects').update({
        sms_opted_out: true,
        sms_opted_out_at: new Date().toISOString(),
        sms_consent: false,
        sequence_active: false,
        sequence_stopped_reason: 'stop',
      }).eq('id', prospect.id)
    }
    await supabase.from('sequence_log').insert({
      prospect_id: prospect.id,
      day: 0,
      type: 'sms',
      message: day0Message,
      status: 'failed',
    })
  }

  return NextResponse.json({ success: true, prospect })
}

export async function GET() {
  const auth = await requireAdmin()
  if (!auth.ok) return auth.response

  const supabase = await createAdminClient()

  const [{ data: prospects }, { data: replies }] = await Promise.all([
    supabase.from('prospects').select('*').order('created_at', { ascending: false }),
    supabase.from('prospect_replies').select('*').order('created_at', { ascending: false }),
  ])

  return NextResponse.json({ prospects: prospects || [], replies: replies || [] })
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdmin()
  if (!auth.ok) return auth.response

  const body = await req.json()
  const supabase = await createAdminClient()

  if (body?.type === 'prospect' && body.id && body.status) {
    const { error } = await supabase.from('prospects').update({ status: body.status }).eq('id', body.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  }

  if (body?.type === 'prospect' && body.id && typeof body.sms_consent === 'boolean') {
    if (!(await outreachSchemaReady())) {
      return NextResponse.json({ error: 'Prospect consent migration has not been applied' }, { status: 503 })
    }
    const update = body.sms_consent
      ? { ...consentFields(true, 'admin_edit'), sms_opted_out: false }
      : { sms_consent: false }
    const { error } = await supabase.from('prospects').update(update).eq('id', body.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  }

  if (body?.type === 'reply' && body.id) {
    const { error } = await supabase.from('prospect_replies').update({ read: true }).eq('id', body.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  }

  return NextResponse.json({ error: 'Invalid update' }, { status: 400 })
}
