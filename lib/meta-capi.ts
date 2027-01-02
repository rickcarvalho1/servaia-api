import { createHash } from 'crypto'
import { metaCapiConfigured, metaCapiToken, serverMetaPixelId } from '@/lib/meta-pixel'
import type { SignupAttribution } from '@/lib/attribution'

export type MetaCapiSignupInput = {
  eventId: string
  email?: string | null
  attribution?: SignupAttribution | null
  clientIp?: string | null
  userAgent?: string | null
  eventSourceUrl?: string | null
  adsOptedOut?: boolean
}

function sha256Normalized(value: string): string {
  return createHash('sha256').update(value.trim().toLowerCase()).digest('hex')
}

export function buildMetaCapiPayload(input: MetaCapiSignupInput) {
  const userData: Record<string, unknown> = {}
  if (input.email) userData.em = [sha256Normalized(input.email)]
  if (input.clientIp) userData.client_ip_address = input.clientIp
  if (input.userAgent) userData.client_user_agent = input.userAgent
  if (input.attribution?.fbc) userData.fbc = input.attribution.fbc
  if (input.attribution?.fbp) userData.fbp = input.attribution.fbp

  return {
    data: [
      {
        event_name: 'CompleteRegistration',
        event_time: Math.floor(Date.now() / 1000),
        event_id: input.eventId,
        action_source: 'website',
        event_source_url: input.eventSourceUrl || undefined,
        user_data: userData,
      },
    ],
  }
}

export async function sendMetaCompleteRegistration(input: MetaCapiSignupInput): Promise<{ sent: boolean; skipped: boolean }> {
  if (input.adsOptedOut || !metaCapiConfigured()) {
    return { sent: false, skipped: true }
  }

  const pixelId = serverMetaPixelId()
  const token = metaCapiToken()
  if (!pixelId || !token) return { sent: false, skipped: true }

  try {
    const response = await fetch(`https://graph.facebook.com/v21.0/${pixelId}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...buildMetaCapiPayload(input),
        access_token: token,
      }),
    })
    if (!response.ok) {
      console.error('Meta Conversions API request failed', response.status)
      return { sent: false, skipped: false }
    }
    return { sent: true, skipped: false }
  } catch {
    console.error('Meta Conversions API request failed')
    return { sent: false, skipped: false }
  }
}

export function clientIpFromHeaders(headers: Headers): string | null {
  const forwarded = headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0]?.trim() || null
  return headers.get('x-real-ip')
}
