import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import twilio from 'twilio'
import { Resend } from 'resend'
import { getFromEmail, getSupportEmail } from '@/lib/email'
import { outreachSchemaReady } from '@/lib/prospect-outreach-db'
import {
  alreadySentDay,
  buildDay5Email,
  canSendAutomatedSms,
  canSendDay5Email,
  DAY2_TEXT,
  DAY8_TEXT,
  fillFirstName,
  firstNameFromOwner,
  getUnsubscribeSecret,
  isTwilioOptOutError,
  signUnsubscribeToken,
  unsubscribeApiUrl,
  unsubscribePageUrl,
} from '@/lib/prospect-outreach'

function getTwilioClient() { return twilio(process.env.TWILIO_ACCOUNT_SID!, process.env.TWILIO_AUTH_TOKEN!) }
function getResend() { return new Resend(process.env.RESEND_API_KEY!) }
const FROM_EMAIL = getFromEmail()
const TWILIO_FROM = process.env.TWILIO_PHONE_NUMBER!

function daysBetween(date1: Date, date2: Date) {
  return Math.floor((date2.getTime() - date1.getTime()) / (1000 * 60 * 60 * 24))
}

async function markOptedOut(supabase: Awaited<ReturnType<typeof createAdminClient>>, prospectId: string) {
  await supabase.from('prospects').update({
    sms_opted_out: true,
    sms_opted_out_at: new Date().toISOString(),
    sms_consent: false,
    sequence_active: false,
    sequence_stopped_reason: 'stop',
  }).eq('id', prospectId)
}

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!(await outreachSchemaReady())) {
    return NextResponse.json({ sent: 0, skipped: 'migration_missing' })
  }

  const supabase = await createAdminClient()
  const now = new Date()

  const { data: prospects, error: prospectError } = await supabase
    .from('prospects')
    .select('*')
    .eq('sequence_active', true)
    .not('status', 'in', '("Signed Up","Dead")')

  if (prospectError) {
    return NextResponse.json({ sent: 0, skipped: 'migration_missing' })
  }

  if (!prospects || prospects.length === 0) {
    return NextResponse.json({ sent: 0 })
  }

  let sent = 0
  const skipped: Array<{ prospectId: string; day: number; reason: string }> = []

  for (const prospect of prospects) {
    const daysSinceCreated = daysBetween(new Date(prospect.created_at), now)
    const firstName = firstNameFromOwner(prospect.owner_name)

    const { data: logs, error: logError } = await supabase
      .from('sequence_log')
      .select('day, type, status')
      .eq('prospect_id', prospect.id)

    if (logError) {
      return NextResponse.json({ sent: 0, skipped: 'migration_missing' })
    }

    for (const targetDay of [2, 5, 8]) {
      if (daysSinceCreated !== targetDay) continue
      if (alreadySentDay(logs, targetDay)) {
        skipped.push({ prospectId: prospect.id, day: targetDay, reason: 'duplicate' })
        continue
      }

      try {
        if (targetDay === 2 || targetDay === 8) {
          if (!canSendAutomatedSms(prospect)) {
            skipped.push({
              prospectId: prospect.id,
              day: targetDay,
              reason: prospect.sms_opted_out ? 'opted_out' : 'no_consent',
            })
            continue
          }

          const template = targetDay === 2 ? DAY2_TEXT : DAY8_TEXT
          const message = fillFirstName(template, firstName)
          const { prospectSmsEnabled } = await import('@/lib/sms-consent')
          const { smsIsEnabled } = await import('@/lib/visit-messages')
          if (!prospectSmsEnabled() || !smsIsEnabled()) {
            skipped.push({ prospectId: prospect.id, day: targetDay, reason: 'sms_off' })
            continue
          }
          try {
            await getTwilioClient().messages.create({ body: message, from: TWILIO_FROM, to: prospect.phone })
          } catch (err) {
            if (isTwilioOptOutError(err)) {
              await markOptedOut(supabase, prospect.id)
              skipped.push({ prospectId: prospect.id, day: targetDay, reason: 'opted_out' })
              break
            }
            throw err
          }

          const { error: insertError } = await supabase.from('sequence_log').insert({
            prospect_id: prospect.id, day: targetDay, type: 'sms',
            message, sent_at: now.toISOString(), status: 'sent',
          })
          if (insertError) {
            skipped.push({ prospectId: prospect.id, day: targetDay, reason: 'duplicate' })
            continue
          }
          logs?.push({ day: targetDay, type: 'sms', status: 'sent' })
          sent++
        }

        if (targetDay === 5) {
          const decision = canSendDay5Email(prospect, logs)
          if (!decision.ok) {
            skipped.push({ prospectId: prospect.id, day: 5, reason: decision.reason })
            continue
          }

          const secret = getUnsubscribeSecret()
          const token = secret ? signUnsubscribeToken(prospect.id, secret) : null
          if (!token) {
            skipped.push({ prospectId: prospect.id, day: 5, reason: 'unsubscribe_unconfigured' })
            continue
          }

          const email = buildDay5Email({
            firstName,
            unsubscribeUrl: unsubscribePageUrl(token),
          })
          await getResend().emails.send({
            from: FROM_EMAIL,
            to: prospect.email,
            subject: email.subject,
            html: email.html,
            text: email.text,
            replyTo: getSupportEmail(),
            headers: {
              'List-Unsubscribe': `<${unsubscribeApiUrl(token)}>`,
              'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
            },
          })

          const { error: insertError } = await supabase.from('sequence_log').insert({
            prospect_id: prospect.id, day: targetDay, type: 'email',
            message: email.subject, sent_at: now.toISOString(), status: 'sent',
          })
          if (insertError) {
            skipped.push({ prospectId: prospect.id, day: 5, reason: 'duplicate' })
            continue
          }
          logs?.push({ day: 5, type: 'email', status: 'sent' })
          sent++
        }
      } catch (err) {
        console.error(`Failed day ${targetDay} for ${prospect.id}:`, err)
        await supabase.from('sequence_log').insert({
          prospect_id: prospect.id, day: targetDay,
          type: targetDay === 5 ? 'email' : 'sms', status: 'failed',
          message: targetDay === 5 ? 'No more billing night' : 'sms_failed',
        })
      }
    }

    if (daysSinceCreated >= 9) {
      await supabase.from('prospects')
        .update({ sequence_active: false, sequence_stopped_reason: 'completed' })
        .eq('id', prospect.id)
    }
  }

  return NextResponse.json({ sent, processed: prospects.length, skipped })
}
