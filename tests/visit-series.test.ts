import { describe, expect, it } from 'vitest'
import { chooseCustomerChannel, onTheWayMessage, reminderMessage, SMS_MONTHLY_CAP } from '../lib/visit-messages'
import { doubleChargeWarning, nextVisitDate, seriesPriceAtCompletion, visitDatesInHorizon, visitScheduledFor } from '../lib/visit-series'
import { zonedLocalToIso, zonedDateKey, formatBusinessTime } from '../lib/timezone'

describe('repeat visits', () => {
  it('generates weekly dates once and skips dates already stored', () => {
    const first = visitDatesInHorizon({
      frequency: 'weekly',
      startDate: '2026-12-30',
      timeLocal: '08:00',
      fromDate: '2026-12-30',
      horizonDays: 21,
    })
    expect(first).toEqual(['2026-12-30', '2027-01-06', '2027-01-13', '2027-01-20'])
    const again = visitDatesInHorizon({
      frequency: 'weekly',
      startDate: '2026-12-30',
      timeLocal: '08:00',
      fromDate: '2026-12-30',
      horizonDays: 21,
      existingDates: first,
    })
    expect(again).toEqual([])
  })

  it('keeps a skipped date from coming back', () => {
    expect(visitDatesInHorizon({
      frequency: 'weekly',
      startDate: '2026-12-30',
      timeLocal: '08:00',
      fromDate: '2026-12-30',
      horizonDays: 7,
      skippedDates: ['2026-12-30'],
    })).toEqual(['2027-01-06'])
  })

  it('advances every 4 weeks and monthly visits', () => {
    expect(nextVisitDate('2026-12-30', 'four_weeks')).toBe('2027-01-27')
    expect(nextVisitDate('2026-01-31', 'monthly')).toBe('2026-02-28')
  })

  it('stores 8:00 in New York as the matching UTC instant across DST', () => {
    const winter = visitScheduledFor('2026-01-15', '08:00', 'America/New_York')
    const summer = visitScheduledFor('2026-07-15', '08:00', 'America/New_York')
    expect(winter).toBe('2026-01-15T13:00:00.000Z')
    expect(summer).toBe('2026-07-15T12:00:00.000Z')
    expect(zonedDateKey(winter, 'America/New_York')).toBe('2026-01-15')
    expect(formatBusinessTime(summer, 'America/New_York')).toMatch(/8:00/)
    const gap = zonedLocalToIso('2026-03-08', '02:30', 'America/New_York')
    expect(zonedDateKey(gap, 'America/New_York')).toBe('2026-03-08')
  })

  it('uses the saved customer price unless the series has a fixed price', () => {
    expect(seriesPriceAtCompletion({ savedPrices: [55, 20] })).toBe(75)
    expect(seriesPriceAtCompletion({ fixedPrice: 90, savedPrices: [55] })).toBe(90)
  })

  it('warns when a customer has both a fixed-date plan and a repeat series', () => {
    expect(doubleChargeWarning(true, true)).toMatch(/charge twice/)
    expect(doubleChargeWarning(true, false)).toBeNull()
  })
})

describe('visit messages', () => {
  it('uses the short reminder and on-the-way wording', () => {
    expect(reminderMessage('Maple Clean', '8:00 AM')).toBe('Maple Clean reminder: your visit is tomorrow at 8:00 AM.')
    expect(onTheWayMessage('Maple Clean', 30)).toBe('Maple Clean is on the way. Arriving in about 30 min.')
    expect(onTheWayMessage('Maple Clean', 30).length).toBeLessThan(160)
  })

  it('texts only when the customer opted in, otherwise emails, and falls back at the cap', () => {
    expect(chooseCustomerChannel({ phone: '555', sms_opt_in: true, email: 'a@example.test' }, { allowSms: true, smsCount: 0 }).channel).toBe('sms')
    expect(chooseCustomerChannel({ phone: '555', sms_opt_in: false, email: 'a@example.test' }, { allowSms: true, smsCount: 0 }).channel).toBe('email')
    expect(chooseCustomerChannel({ phone: '555', sms_opt_in: true, email: 'a@example.test' }, { allowSms: true, smsCount: SMS_MONTHLY_CAP })).toMatchObject({ channel: 'email', fallback: true })
    expect(chooseCustomerChannel({ phone: '555', sms_opt_in: false }, { allowSms: true, smsCount: 0 }).channel).toBeNull()
  })
})
