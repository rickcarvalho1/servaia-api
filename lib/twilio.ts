import twilio from 'twilio'

export function validateTwilioSignature(params: {
  signature: string | null
  url: string
  form: Record<string, string>
}): boolean {
  const authToken = process.env.TWILIO_AUTH_TOKEN
  if (!authToken || !params.signature) return false
  return twilio.validateRequest(authToken, params.signature, params.url, params.form)
}

export function getTwilioWebhookUrl(request: Request, path: string): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '')
  if (configured) return `${configured}${path}`
  return request.url
}
