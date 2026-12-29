import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { getTwilioWebhookUrl, validateTwilioSignature } from '@/lib/twilio'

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

  const { data: prospect } = await supabase
    .from('prospects')
    .select('id, status')
    .eq('phone', from)
    .single()

  await supabase.from('prospect_replies').insert({
    prospect_id: prospect?.id || null,
    from_phone: from,
    message: body,
    read: false,
  })

  if (prospect) {
    await supabase.from('prospects').update({
      sequence_active: false,
      sequence_stopped_reason: 'replied',
      status: prospect.status === 'Contacted' ? 'Replied' : prospect.status,
    }).eq('id', prospect.id)
  }

  return new NextResponse(
    '<?xml version="1.0" encoding="UTF-8"?><Response></Response>',
    { headers: { 'Content-Type': 'text/xml' } },
  )
}
