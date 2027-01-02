import { describe, expect, it } from 'vitest'
import { ownerDisputeEmail, ownerFailedEmail, receiptContactLine, receiptEmailHtml, receiptEmailSubject, receiptSms } from '../lib/receipt-copy'
import { getFromHeader, receiptFromName } from '../lib/email'
import { formatBusinessDate, monthKey, todayKey } from '../lib/timezone'
import { cardChargeBlocked, remainingBalance } from '../lib/offline-payments'
import QRCode from 'qrcode'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'

describe('receipt wording', () => {
  it('does not say a card was charged for cash', () => {
    const text = receiptSms({
      kind: 'offline',
      customerName: 'Riley',
      businessName: 'Maple Lawn',
      services: 'Mow',
      amount: '40.00',
      date: 'Dec 28, 2026',
      paidHow: 'cash',
    })
    expect(text).toContain('by cash')
    expect(text).not.toContain('card')
    expect(receiptEmailHtml({
      kind: 'card',
      customerName: 'Joe',
      businessName: 'Maple Lawn',
      services: 'Mow',
      amount: '50.00',
      date: 'Dec 28, 2026',
      cardBrand: 'visa',
      cardLast4: '4242',
    })).toContain('ending in 4242')
    expect(receiptEmailHtml({
      kind: 'card',
      customerName: 'Joe',
      businessName: 'Maple Lawn',
      services: 'Mow',
      amount: '50.00',
      date: 'Dec 28, 2026',
    })).not.toContain('home services')
  })
})

describe('business day', () => {
  it('keeps an Eastern evening on the same local day', () => {
    const evening = new Date('2026-12-30T01:54:00.000Z')
    expect(todayKey('America/New_York', evening)).toBe('2026-12-29')
    expect(formatBusinessDate(evening, 'America/New_York')).toBe('Dec 29, 2026')
  })

  it('keeps a Pacific evening on the same local day', () => {
    const evening = new Date('2026-12-30T04:54:00.000Z')
    expect(todayKey('America/Los_Angeles', evening)).toBe('2026-12-29')
    expect(formatBusinessDate(evening, 'America/Los_Angeles')).toBe('Dec 29, 2026')
  })

  it('keeps month-end evening in the business month', () => {
    const evening = new Date('2027-01-01T01:54:00.000Z')
    expect(todayKey('America/New_York', evening)).toBe('2026-12-31')
    expect(monthKey('America/New_York', evening)).toBe('2026-12')
    expect(formatBusinessDate(evening, 'America/New_York')).toBe('Dec 31, 2026')
  })
})

describe('money safety helpers', () => {
  it('blocks a card charge after cash is marked paid', () => {
    expect(cardChargeBlocked({ amount: 100, amount_received: 100, payment_status: 'paid' })).toContain('already marked paid')
  })

  it('tracks a partial cash payment', () => {
    expect(remainingBalance({ amount: 100, amount_received: 40, payment_status: 'partial' })).toBe(60)
  })
})

describe('one receipt wording stays distinct', () => {
  it('refunds and card charges use different sentences', () => {
    const card = receiptSms({
      kind: 'card',
      customerName: 'Sam',
      businessName: 'Maple Lawn',
      services: 'Mow',
      amount: '100.00',
      date: 'Dec 30, 2026',
      cardBrand: 'visa',
      cardLast4: '4242',
    })
    const refund = receiptSms({
      kind: 'refund',
      customerName: 'Sam',
      businessName: 'Maple Lawn',
      services: 'Mow',
      amount: '100.00',
      date: 'Dec 30, 2026',
    })
    expect(card).toContain('charged $100.00')
    expect(card).toContain('Visa ending in 4242')
    expect(receiptEmailSubject({
      kind: 'card',
      customerName: 'Sam',
      businessName: 'Maple Lawn',
      services: 'Mow',
      amount: '100.00',
      date: 'Dec 29, 2026',
    })).toBe('Your receipt from Maple Lawn')
    expect(receiptFromName('SERVAIA LIVE TEST')).toBe('SERVAIA LIVE TEST via Servaia')
    expect(getFromHeader(receiptFromName('SERVAIA LIVE TEST'))).toContain('SERVAIA LIVE TEST via Servaia')
    expect(receiptContactLine({
      businessName: 'SERVAIA LIVE TEST',
      contactEmail: 'hello@wellservedfinancial.com',
      contactPhone: '6033059189',
    })).toBe('Questions? Contact SERVAIA LIVE TEST at hello@wellservedfinancial.com or 6033059189.')
    expect(receiptEmailHtml({
      kind: 'card',
      customerName: 'Sam',
      businessName: 'Maple Lawn',
      services: 'Mow',
      amount: '100.00',
      date: 'Dec 29, 2026',
      contactEmail: 'owner@maple.test',
    })).toContain('Questions? Contact Maple Lawn at owner@maple.test.')
    expect(ownerFailedEmail('Sam', '100.00', 'card declined').subject).toBe('Payment failed: Sam, $100.00')
    expect(ownerDisputeEmail('Sam', '100.00').subject).toBe('Dispute opened: Sam, $100.00')
    expect(ownerFailedEmail('Sam', '100.00', 'card declined').html).toContain('did not go through')
    expect(ownerDisputeEmail('Sam', '100.00').html).toContain('disputed')
    expect(refund).toContain('refunded $100.00')
    expect(refund).not.toContain('charged')
  })
})

describe('QR code', () => {
  it('decodes to the job pay link', async () => {
    const url = 'https://app.example.test/pay/abc123'
    const png = PNG.sync.read(await QRCode.toBuffer(url, { width: 280, margin: 2 }))
    const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)
    expect(decoded?.data).toBe(url)
  })
})
