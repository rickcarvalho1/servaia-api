import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import {
  attributionFromSearchParams,
  attributionToColumns,
  cookieDomainForHost,
  firstTouchAttribution,
  isMissingAttributionColumnError,
  parseAttributionCookie,
  serializeAttributionCookie,
} from '../lib/attribution'
import {
  buildAttributionReportRow,
  firstLiveCardChargeAt,
  summarizeAttribution,
} from '../lib/attribution-report'
import { normalizeMetaPixelId, publicMetaPixelId } from '../lib/meta-pixel'
import { buildMetaCapiPayload, sendMetaCompleteRegistration } from '../lib/meta-capi'

describe('first-touch attribution', () => {
  it('captures utm, click ids, referrer, and landing page', () => {
    const attr = attributionFromSearchParams(
      'utm_source=meta&utm_medium=paid_social&utm_campaign=spring_test&utm_content=video_a&fbclid=abc123&gclid=gclid123',
      {
        referrer: 'https://l.facebook.com/',
        landingPage: 'https://www.servaiapay.com/?utm_source=meta',
        capturedAt: '2027-01-02T00:00:00.000Z',
      },
    )
    expect(attr.utm_source).toBe('meta')
    expect(attr.utm_campaign).toBe('spring_test')
    expect(attr.utm_content).toBe('video_a')
    expect(attr.fbclid).toBe('abc123')
    expect(attr.gclid).toBe('gclid123')
    expect(attr.fbc).toContain('abc123')
    expect(attr.landing_page).toContain('servaiapay.com')
  })

  it('keeps the first visit and does not overwrite later campaigns', () => {
    const first = attributionFromSearchParams('utm_source=meta&utm_campaign=spring_test', {
      landingPage: 'https://www.servaiapay.com/',
      capturedAt: '2027-01-02T00:00:00.000Z',
    })
    const later = attributionFromSearchParams('utm_source=google&utm_campaign=brand', {
      landingPage: 'https://www.servaiapay.com/hvac-payment-software',
    })
    const kept = firstTouchAttribution(first, later)
    expect(kept.utm_source).toBe('meta')
    expect(kept.utm_campaign).toBe('spring_test')
    expect(kept.landing_page).toBe('https://www.servaiapay.com/')
  })

  it('round-trips the cookie and scopes it to servaiapay.com', () => {
    const attr = attributionFromSearchParams('utm_source=meta&utm_content=video_a')
    const parsed = parseAttributionCookie(serializeAttributionCookie(attr))
    expect(parsed?.utm_source).toBe('meta')
    expect(parsed?.utm_content).toBe('video_a')
    expect(cookieDomainForHost('www.servaiapay.com')).toBe('.servaiapay.com')
    expect(cookieDomainForHost('app.servaiapay.com')).toBe('.servaiapay.com')
    expect(cookieDomainForHost('localhost:3000')).toBeUndefined()
  })

  it('maps attribution onto business columns', () => {
    const columns = attributionToColumns(
      { utm_source: 'meta', utm_campaign: 'spring_test', fbclid: 'abc' },
      'event-1',
    )
    expect(columns.signup_utm_source).toBe('meta')
    expect(columns.signup_conversion_event_id).toBe('event-1')
    expect(isMissingAttributionColumnError("Could not find the 'signup_utm_source' column")).toBe(true)
  })
})

describe('meta pixel and capi guards', () => {
  it('accepts only numeric pixel ids and stays off when unset', () => {
    expect(normalizeMetaPixelId('')).toBeNull()
    expect(normalizeMetaPixelId('not-a-pixel')).toBeNull()
    expect(normalizeMetaPixelId('1234567890')).toBe('1234567890')
    const original = process.env.NEXT_PUBLIC_META_PIXEL_ID
    delete process.env.NEXT_PUBLIC_META_PIXEL_ID
    expect(publicMetaPixelId()).toBeNull()
    if (original === undefined) delete process.env.NEXT_PUBLIC_META_PIXEL_ID
    else process.env.NEXT_PUBLIC_META_PIXEL_ID = original
  })

  it('builds a CompleteRegistration payload with event_id and skips when unset', async () => {
    const payload = buildMetaCapiPayload({
      eventId: 'evt-1',
      email: 'Owner@Example.com',
      attribution: { fbc: 'fb.1.1.abc', fbp: 'fb.1.1.xyz' },
    })
    expect(payload.data[0].event_name).toBe('CompleteRegistration')
    expect(payload.data[0].event_id).toBe('evt-1')
    expect(JSON.stringify(payload)).not.toContain('Owner@Example.com')

    const originalId = process.env.META_PIXEL_ID
    const originalToken = process.env.META_CAPI_TOKEN
    delete process.env.META_PIXEL_ID
    delete process.env.META_CAPI_TOKEN
    delete process.env.NEXT_PUBLIC_META_PIXEL_ID
    await expect(sendMetaCompleteRegistration({ eventId: 'evt-1' })).resolves.toEqual({ sent: false, skipped: true })
    if (originalId === undefined) delete process.env.META_PIXEL_ID
    else process.env.META_PIXEL_ID = originalId
    if (originalToken === undefined) delete process.env.META_CAPI_TOKEN
    else process.env.META_CAPI_TOKEN = originalToken
  })

  it('does not hardcode a pixel id in marketing pages or tracking', () => {
    const files = [
      'public/index.html',
      'public/tracking.js',
      'app/layout.tsx',
      'app/api/public/tracking-config/route.ts',
    ]
    for (const file of files) {
      const text = readFileSync(file, 'utf8')
      expect(text).not.toMatch(/fbq\('init',\s*'\d+'\)/)
      expect(text).not.toContain('META_CAPI_TOKEN=')
    }
    expect(readFileSync('public/index.html', 'utf8')).toContain('/tracking.js')
    expect(readFileSync('public/tracking.js', 'utf8')).toContain('CompleteRegistration')
    expect(readFileSync('supabase/migrations/20270117_signup_attribution.sql', 'utf8')).toContain('signup_attribution_report')
    expect(readFileSync('supabase/migrations/20270117_signup_attribution.sql', 'utf8')).toContain('security_invoker = true')
  })
})

describe('attribution report', () => {
  it('counts payouts and first live card charges by source, campaign, and ad', () => {
    const payments = [
      {
        id: 'p1',
        business_id: 'biz-meta',
        payment_status: 'charged',
        payment_method_type: 'card',
        stripe_charge_id: 'ch_1',
        completed_at: '2026-12-12T16:00:00.000Z',
      },
      {
        id: 'p2',
        business_id: 'biz-meta',
        payment_status: 'charged',
        payment_method_type: 'us_bank_account',
        stripe_charge_id: 'ch_ach',
        completed_at: '2026-12-01T16:00:00.000Z',
      },
    ]
    expect(firstLiveCardChargeAt('biz-meta', payments)).toBe('2026-12-12T16:00:00.000Z')

    const rows = [
      buildAttributionReportRow(
        {
          id: 'biz-meta',
          company_name: 'Maple Lawn',
          stripe_account_id: 'acct_1',
          stripe_connect_status: 'active',
          signup_utm_source: 'meta',
          signup_utm_campaign: 'spring_test',
          signup_utm_content: 'video_a',
        },
        payments,
      ),
      buildAttributionReportRow(
        {
          id: 'biz-direct',
          company_name: 'Direct Co',
          stripe_connect_status: 'pending',
        },
        [],
      ),
    ]
    const summary = summarizeAttribution(rows)
    expect(summary.find((row) => row.source === 'meta')).toMatchObject({
      source: 'meta',
      campaign: 'spring_test',
      ad: 'video_a',
      signups: 1,
      payoutsConnected: 1,
      firstLiveCardCharges: 1,
    })
  })
})
