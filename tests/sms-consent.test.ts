import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { receiptSms } from '../lib/receipt-copy'
import { cancellationReceiptText } from '../lib/cancellation'
import { onTheWayMessage, reminderMessage } from '../lib/visit-messages'
import {
  SMS_HELP_REPLY,
  SMS_OPT_IN_LABEL,
  SMS_START_REPLY,
  SMS_STOP_REPLY,
  phonesMatch,
  smsConfirmationText,
  smsKeyword,
  smsOptInBody,
  toE164,
  withSmsFooter,
} from '../lib/sms-consent'

describe('SMS consent wording and gates', () => {
  it('uses the approved opt-in and keyword replies', () => {
    expect(SMS_OPT_IN_LABEL).toBe('Text me updates from Servaia (optional).')
    expect(smsOptInBody('Maple Clean')).toBe('I agree to receive text messages from Servaia, sent for Maple Clean, at the mobile number on file. These are receipts, refund notices, visit reminders, and "on the way" updates. Message frequency varies. Message and data rates may apply. Reply HELP for help or STOP to opt out. Consent is not a condition of saving a card or any purchase.')
    expect(smsConfirmationText('Maple Clean')).toBe("Servaia: You're signed up for Maple Clean updates: receipts, refunds, visit reminders and on-the-way alerts. Msg frequency varies. Msg & data rates may apply. Reply HELP for help, STOP to opt out.")
    expect(SMS_HELP_REPLY).toBe('Servaia account updates: Help at support@servaiapay.com or (603) 207-8782. Msg & data rates may apply. Reply STOP to opt out.')
    expect(SMS_STOP_REPLY).toBe("Servaia: You're unsubscribed and will get no more texts from this number. Reply START to resubscribe.")
    expect(SMS_START_REPLY).toBe("Servaia: You're resubscribed to Servaia account updates. Msg frequency varies. Msg & data rates may apply. Reply HELP for help, STOP to opt out.")
  })

  it('ends customer texts with Sent via Servaia', () => {
    expect(receiptSms({ kind: 'refund', customerName: 'Sam', businessName: 'Maple', services: 'Mow', amount: '10.00', date: 'Dec 30' })).toMatch(/Sent via Servaia\.$/)
    expect(reminderMessage('Maple', '8:00 AM')).toMatch(/Sent via Servaia\.$/)
    expect(onTheWayMessage('Maple')).toMatch(/Sent via Servaia\.$/)
    expect(cancellationReceiptText('Maple', '40.00', 'Mow', 'Dec 30')).toMatch(/Sent via Servaia\.$/)
    expect(withSmsFooter('Hello.')).toBe('Hello. Sent via Servaia.')
  })

  it('matches phones and keywords', () => {
    expect(phonesMatch('(603) 207-8782', '+16032078782')).toBe(true)
    expect(toE164('(603) 207-8782')).toBe('+16032078782')
    expect(smsKeyword('STOP')).toBe('stop')
    expect(smsKeyword('start')).toBe('start')
    expect(smsKeyword('HELP')).toBe('help')
  })

  it('keeps quote links and card-save links off Twilio', () => {
    const quotes = readFileSync('lib/quote-payments.ts', 'utf8')
    const sendLink = readFileSync('app/api/auth/send-link/route.ts', 'utf8')
    expect(quotes).not.toContain('sendSMS')
    expect(sendLink).not.toContain('Messages.json')
    expect(readFileSync('app/api/auth/confirm/route.ts', 'utf8')).not.toContain('sms_opt_in: Boolean(smsOptIn)')
  })
})
