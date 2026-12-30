import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { getTwilioWebhookUrl, validateTwilioSignature } from '@/lib/twilio'
import { outreachSchemaReady } from '@/lib/prospect-outreach-db'
import { isStopMessage, phonesMatch } from '@/lib/prospect-outreach'

export async function POST(req: NextRequest) {
  const formData = await req.formData()
  const form: Record<string, string> = {}
  formData.forEach((value, key) => {
    form[key] = String(value)
  })

  const signature = req.headers.get('x-twilio-signature')
  const url = getTwilioWebhookUrl(req, '/api/webhook/twilio-prospects')
  if (!validateTwilioSignature({ signature, url, form })) {
    return NextResponse.json({ error: 'Invalid Twilio signature' }, { status: 403 })
  }

  const supabase = await createAdminClient()
  const from = form.From
  const body = form.Body

  if (!from || !body) {
    return new NextResponse('', { status: 200 })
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
    const stop = isStopMessage(body)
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

  return new NextResponse(
    '<?xml version="1.0" encoding="UTF-8"?><Response></Response>',
    { headers: { 'Content-Type': 'text/xml' } },
  )
}
