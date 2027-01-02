import type { NextRequest } from 'next/server'
import {
  ATTRIBUTION_COOKIE,
  adsOptedOut,
  attributionFromSearchParams,
  firstTouchAttribution,
  parseAttribution,
  parseAttributionCookie,
  readCookieValue,
  type SignupAttribution,
} from '@/lib/attribution'

export function attributionFromRequest(request: NextRequest, bodyAttribution?: unknown): SignupAttribution {
  const cookieAttr = parseAttributionCookie(readCookieValue(request.headers.get('cookie'), ATTRIBUTION_COOKIE))
  const bodyAttr = parseAttribution(bodyAttribution)
  const referer = request.headers.get('referer')
  let queryAttr: SignupAttribution = {}
  if (referer) {
    try {
      const url = new URL(referer)
      queryAttr = attributionFromSearchParams(url.searchParams, {
        referrer: referer,
        landingPage: url.toString(),
        fbc: readCookieValue(request.headers.get('cookie'), '_fbc'),
        fbp: readCookieValue(request.headers.get('cookie'), '_fbp'),
      })
    } catch {
      queryAttr = {}
    }
  }

  const merged = firstTouchAttribution(cookieAttr, firstTouchAttribution(bodyAttr, queryAttr))
  const fbc = readCookieValue(request.headers.get('cookie'), '_fbc')
  const fbp = readCookieValue(request.headers.get('cookie'), '_fbp')
  return {
    ...merged,
    fbc: merged.fbc || fbc || undefined,
    fbp: fbp || merged.fbp || undefined,
  }
}

export function requestAdsOptedOut(request: NextRequest): boolean {
  return adsOptedOut(request.headers.get('cookie'))
}
