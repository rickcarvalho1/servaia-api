import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { getTwilioWebhookUrl, validateTwilioSignature } from '@/lib/twilio'
import { phonesMatch, smsKeyword } from '@/lib/sms-consent'
import { outreachSchemaReady } from '@/lib/prospect-outreach-db'
import { isStopMessage } from '@/lib/prospect-outreach'

const EMPTY = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>'

export async function POST(req: NextRequest) {
  const formData = await req.formData()
  const form: Record<string, string> = {}
  formData.forEach((value, key) => {
    form[key] = String(value)
  })

  const signature = req.headers.get('x-twilio-signature')
  const url = getTwilioWebhookUrl(req, '/api/webhook/twilio')
  if (!validateTwilioSignature({ signature, url, form })) {
    return NextResponse.json({ error: 'Invalid Twilio signature' }, { status: 403 })
  }

  const from = form.From
  const body = form.Body
  if (!from || !body) {
    return new NextResponse(EMPTY, { headers: { 'Content-Type': 'text/xml' } })
  }

  const supabase = createAdminClient()
  const keyword = smsKeyword(body)

  const { data: customers } = await supabase.from('customers').select('id, phone, sms_opt_in, sms_opt_in_at')
  const matches = (customers || []).filter((row: { phone?: string | null }) => phonesMatch(row.phone, from))

  if (keyword === 'stop') {
    for (const customer of matches) {
      await supabase.from('customers').update({
        sms_opt_in: false,
        sms_opted_out_at: new Date().toISOString(),
      }).eq('id', customer.id)
    }
  }

  if (keyword === 'start') {
    for (const customer of matches) {
      if (!customer.sms_opt_in_at) continue
      await supabase.from('customers').update({
        sms_opt_in: true,
        sms_opted_out_at: null,
      }).eq('id', customer.id)
    }
  }

  const schemaReady = await outreachSchemaReady()
  const { data: prospects } = await supabase
    .from('prospects')
    .select(schemaReady ? 'id, status, phone, sms_opted_out' : 'id, status, phone')
  const prospect = (prospects || []).find((row: { phone?: string | null }) => phonesMatch(row.phone, from)) || null

  await supabase.from('prospect_replies').insert({
    prospect_id: prospect?.id || null,
    from_phone: from,
    message: body,
    read: false,
  })

  if (prospect) {
    const stop = isStopMessage(body) || keyword === 'stop'
    const update: Record<string, unknown> = {
      sequence_active: false,
      sequence_stopped_reason: stop ? 'stop' : 'replied',
      status: prospect.status === 'Contacted' ? 'Replied' : prospect.status,
    }
    if (schemaReady && stop) {
      update.sms_opted_out = true
      update.sms_opted_out_at = new Date().toISOString()
      update.sms_consent = false
    }
    await supabase.from('prospects').update(update).eq('id', prospect.id)
  }

  // Twilio's standard keyword handling already replies to STOP, START, and HELP.
  return new NextResponse(EMPTY, { headers: { 'Content-Type': 'text/xml' } })
}
