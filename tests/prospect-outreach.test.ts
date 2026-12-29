import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import {
  alreadySentDay,
  buildDay5Email,
  canSendAutomatedSms,
  canSendDay5Email,
  DAY2_TEXT,
  DAY5_SUBJECT,
  DAY8_TEXT,
  fillFirstName,
  hasLoggedEarlierContact,
  isStopMessage,
  isTwilioOptOutError,
  signUnsubscribeToken,
  verifyUnsubscribeToken,
} from '../lib/prospect-outreach'

const migration = readFileSync('supabase/migrations/20261231_prospect_consent.sql', 'utf8')

describe('prospect outreach consent', () => {
  it('does not treat a phone number as SMS consent', () => {
    expect(canSendAutomatedSms({ id: '1', phone: '+16175551212' })).toBe(false)
    expect(canSendAutomatedSms({
      id: '1',
      phone: '+16175551212',
      sms_consent: false,
    })).toBe(false)
  })

  it('requires stored consent timestamp and source', () => {
    expect(canSendAutomatedSms({
      id: '1',
      phone: '+16175551212',
      sms_consent: true,
    })).toBe(false)
    expect(canSendAutomatedSms({
      id: '1',
      phone: '+16175551212',
      sms_consent: true,
      sms_consent_at: '2026-12-29T00:00:00Z',
      sms_consent_source: 'admin_create',
    })).toBe(true)
  })

  it('blocks texts after STOP', () => {
    expect(isStopMessage('STOP')).toBe(true)
    expect(isStopMessage(' stop ')).toBe(true)
    expect(canSendAutomatedSms({
      id: '1',
      phone: '+16175551212',
      sms_consent: true,
      sms_consent_at: '2026-12-29T00:00:00Z',
      sms_consent_source: 'admin_create',
      sms_opted_out: true,
    })).toBe(false)
  })
})

describe('day 5 email rules', () => {
  it('sends to a prospect with email even without text consent, if earlier contact was logged', () => {
    const decision = canSendDay5Email(
      { id: '1', email: 'owner@example.com', sms_consent: false },
      [{ day: 0, type: 'sms', status: 'sent' }],
    )
    expect(decision).toEqual({ ok: true })
  })

  it('does not send day 5 when no earlier contact was logged', () => {
    expect(hasLoggedEarlierContact([])).toBe(false)
    expect(canSendDay5Email(
      { id: '1', email: 'owner@example.com' },
      [],
    )).toEqual({ ok: false, reason: 'no_earlier_contact' })
  })

  it('does not send day 5 after unsubscribe', () => {
    expect(canSendDay5Email(
      { id: '1', email: 'owner@example.com', email_unsubscribed: true },
      [{ day: 2, type: 'sms', status: 'sent' }],
    )).toEqual({ ok: false, reason: 'unsubscribed' })
  })

  it('skips duplicate day sends', () => {
    expect(alreadySentDay([{ day: 2, status: 'sent' }], 2)).toBe(true)
    expect(canSendDay5Email(
      { id: '1', email: 'owner@example.com' },
      [{ day: 0, type: 'sms', status: 'sent' }, { day: 5, type: 'email', status: 'sent' }],
    )).toEqual({ ok: false, reason: 'duplicate' })
  })
})

describe('unsubscribe tokens', () => {
  it('accepts a signed token and rejects a tampered one', () => {
    const token = signUnsubscribeToken('prospect-1', 'test-secret')
    expect(token).toBeTruthy()
    expect(verifyUnsubscribeToken(token, 'test-secret')).toBe('prospect-1')
    expect(verifyUnsubscribeToken(`${token}x`, 'test-secret')).toBeNull()
    expect(verifyUnsubscribeToken(token, 'other-secret')).toBeNull()
  })
})

describe('approved outreach copy', () => {
  it('uses the approved day 2, day 5, and day 8 wording', () => {
    expect(fillFirstName(DAY2_TEXT, 'Ada')).toBe(
      "Hi Ada, it's Rick from Servaia. Your customer saves a card once, your crew taps Job Done, and the card is charged. No billing night, no chasing checks. It's free for up to 10 customers. Want to see it? Reply STOP to opt out.",
    )
    expect(fillFirstName(DAY8_TEXT, 'Ada')).toBe(
      "Hi Ada, last note from me. If you'd like to stop chasing payments, you can start free at servaiapay.com. Rick, Servaia. Reply STOP to opt out.",
    )
    const email = buildDay5Email({ firstName: 'Ada', unsubscribeUrl: 'https://example.com/unsubscribe?token=abc' })
    expect(email.subject).toBe(DAY5_SUBJECT)
    expect(email.text).toContain('Hi Ada,')
    expect(email.text).toContain('I reached out a few days ago about Servaia. Here\'s how it works:')
    expect(email.text).toContain('Rick Carvalho, Founder')
    expect(email.text).toContain('Servaia, PO Box 109, Hollis, NH 03049')
    expect(email.html).toContain('Unsubscribe')
  })
})

describe('fail closed and Twilio opt-out', () => {
  it('treats Twilio 21610 as an opt-out', () => {
    expect(isTwilioOptOutError({ code: 21610 })).toBe(true)
    expect(isTwilioOptOutError({ message: 'Attempt to send to unsubscribed recipient' })).toBe(true)
  })

  it('defaults existing prospects to no consent and is safe to rerun', () => {
    expect(migration).toContain('sms_consent boolean not null default false')
    expect(migration).toContain('add column if not exists sms_consent')
    expect(migration).toContain('sequence_log_prospect_day_sent_uidx')
  })
})
