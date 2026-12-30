import { describe, expect, it } from 'vitest'
import { receiptEmailHtml, receiptSms } from '../lib/receipt-copy'
import { todayKey } from '../lib/timezone'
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
    expect(todayKey('America/New_York', new Date('2026-12-31T01:30:00.000Z'))).toBe('2026-12-30')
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
    expect(card).toContain('ending in 4242')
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
