export const ATTRIBUTION_COOKIE = 'sv_attr'
export const ADS_OPT_OUT_COOKIE = 'sv_ads_opt_out'
export const ATTRIBUTION_MAX_AGE_SECONDS = 90 * 24 * 60 * 60
export const ATTRIBUTION_QUERY_KEYS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'fbclid',
  'gclid',
] as const

export type SignupAttribution = {
  utm_source?: string
  utm_medium?: string
  utm_campaign?: string
  utm_content?: string
  utm_term?: string
  fbclid?: string
  fbc?: string
  fbp?: string
  gclid?: string
  referrer?: string
  landing_page?: string
  captured_at?: string
}

export type AttributionColumns = {
  signup_utm_source: string | null
  signup_utm_medium: string | null
  signup_utm_campaign: string | null
  signup_utm_content: string | null
  signup_utm_term: string | null
  signup_fbclid: string | null
  signup_fbc: string | null
  signup_fbp: string | null
  signup_gclid: string | null
  signup_referrer: string | null
  signup_landing_page: string | null
  signup_captured_at: string | null
  signup_conversion_event_id: string | null
}

const FIELD_MAX = 500

export function clipAttributionValue(value: unknown, max = FIELD_MAX): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  return trimmed.slice(0, max)
}

export function parseAttribution(input: unknown): SignupAttribution {
  if (!input || typeof input !== 'object') return {}
  const raw = input as Record<string, unknown>
  const parsed: SignupAttribution = {}
  const keys: Array<keyof SignupAttribution> = [
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_content',
    'utm_term',
    'fbclid',
    'fbc',
    'fbp',
    'gclid',
    'referrer',
    'landing_page',
    'captured_at',
  ]
  for (const key of keys) {
    const value = clipAttributionValue(raw[key], key === 'landing_page' || key === 'referrer' ? 1000 : FIELD_MAX)
    if (value) parsed[key] = value
  }
  return parsed
}

export function attributionFromSearchParams(
  search: string | URLSearchParams,
  extras: { referrer?: string | null; landingPage?: string | null; fbc?: string | null; fbp?: string | null; capturedAt?: string } = {},
): SignupAttribution {
  const params = typeof search === 'string' ? new URLSearchParams(search.startsWith('?') ? search.slice(1) : search) : search
  const parsed = parseAttribution({
    utm_source: params.get('utm_source'),
    utm_medium: params.get('utm_medium'),
    utm_campaign: params.get('utm_campaign'),
    utm_content: params.get('utm_content'),
    utm_term: params.get('utm_term'),
    fbclid: params.get('fbclid'),
    gclid: params.get('gclid'),
    referrer: extras.referrer,
    landing_page: extras.landingPage,
    fbc: extras.fbc,
    fbp: extras.fbp,
    captured_at: extras.capturedAt,
  })
  if (parsed.fbclid && !parsed.fbc) {
    parsed.fbc = buildFbc(parsed.fbclid, extras.capturedAt)
  }
  return parsed
}

export function buildFbc(fbclid: string, capturedAt?: string): string {
  const ts = capturedAt ? Date.parse(capturedAt) : Date.now()
  const stamp = Number.isFinite(ts) ? ts : Date.now()
  return `fb.1.${stamp}.${fbclid}`
}

export function hasAttributionSignal(attr: SignupAttribution): boolean {
  return Boolean(
    attr.utm_source ||
      attr.utm_medium ||
      attr.utm_campaign ||
      attr.utm_content ||
      attr.utm_term ||
      attr.fbclid ||
      attr.gclid ||
      attr.referrer ||
      attr.landing_page,
  )
}

export function firstTouchAttribution(
  existing: SignupAttribution | null | undefined,
  incoming: SignupAttribution,
): SignupAttribution {
  const current = existing && hasAttributionSignal(existing) ? existing : null
  if (!current) {
    return {
      ...incoming,
      captured_at: incoming.captured_at || new Date().toISOString(),
    }
  }
  return {
    ...current,
    fbc: current.fbc || incoming.fbc,
    fbp: incoming.fbp || current.fbp,
    fbclid: current.fbclid || incoming.fbclid,
  }
}

export function mergeAttribution(
  ...parts: Array<SignupAttribution | null | undefined>
): SignupAttribution {
  return parts.reduce<SignupAttribution>((merged, part) => firstTouchAttribution(merged, parseAttribution(part)), {})
}

export function parseAttributionCookie(raw: string | null | undefined): SignupAttribution | null {
  if (!raw) return null
  try {
    const decoded = decodeURIComponent(raw)
    const parsed = parseAttribution(JSON.parse(decoded))
    return hasAttributionSignal(parsed) || parsed.fbc || parsed.fbp ? parsed : null
  } catch {
    try {
      const parsed = parseAttribution(JSON.parse(raw))
      return hasAttributionSignal(parsed) || parsed.fbc || parsed.fbp ? parsed : null
    } catch {
      return null
    }
  }
}

export function serializeAttributionCookie(attr: SignupAttribution): string {
  return encodeURIComponent(JSON.stringify(parseAttribution(attr)))
}

export function cookieDomainForHost(host: string | null | undefined): string | undefined {
  const hostname = (host || '').split(':')[0].toLowerCase()
  if (hostname === 'servaiapay.com' || hostname.endsWith('.servaiapay.com')) return '.servaiapay.com'
  return undefined
}

export function attributionToColumns(
  attr: SignupAttribution,
  conversionEventId?: string | null,
): AttributionColumns {
  const parsed = parseAttribution(attr)
  return {
    signup_utm_source: parsed.utm_source || null,
    signup_utm_medium: parsed.utm_medium || null,
    signup_utm_campaign: parsed.utm_campaign || null,
    signup_utm_content: parsed.utm_content || null,
    signup_utm_term: parsed.utm_term || null,
    signup_fbclid: parsed.fbclid || null,
    signup_fbc: parsed.fbc || null,
    signup_fbp: parsed.fbp || null,
    signup_gclid: parsed.gclid || null,
    signup_referrer: parsed.referrer || null,
    signup_landing_page: parsed.landing_page || null,
    signup_captured_at: parsed.captured_at || null,
    signup_conversion_event_id: clipAttributionValue(conversionEventId, 80) || null,
  }
}

export function isMissingAttributionColumnError(message: string | null | undefined): boolean {
  return /signup_utm_|signup_fbclid|signup_fbc|signup_fbp|signup_gclid|signup_referrer|signup_landing_page|signup_captured_at|signup_conversion_event_id|schema cache|could not find/i.test(
    message || '',
  )
}

export function attributionQueryFromRecord(attr: SignupAttribution): string {
  const params = new URLSearchParams()
  for (const key of ATTRIBUTION_QUERY_KEYS) {
    const value = attr[key]
    if (value) params.set(key, value)
  }
  return params.toString()
}

export function readCookieValue(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null
  const parts = cookieHeader.split(';')
  for (const part of parts) {
    const [rawName, ...rest] = part.trim().split('=')
    if (rawName === name) return rest.join('=')
  }
  return null
}

export function adsOptedOut(cookieHeader: string | null | undefined): boolean {
  const value = readCookieValue(cookieHeader, ADS_OPT_OUT_COOKIE)
  return value === '1' || value === 'true'
}
