import Stripe from 'stripe'

const PLACEHOLDER_SECRETS = new Set(['', 'whsec_placeholder'])

export function configuredWebhookSecrets(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  return [env.STRIPE_WEBHOOK_SECRET, env.STRIPE_CONNECT_WEBHOOK_SECRET]
    .map((value) => value?.trim() || '')
    .filter((value) => value && !PLACEHOLDER_SECRETS.has(value))
}

export function constructStripeEvent(params: {
  stripe: Stripe
  payload: string
  signature: string | null
  secrets: string[]
}): Stripe.Event {
  if (!params.signature || params.secrets.length === 0) {
    throw new Error('Webhook not configured')
  }

  let lastError: unknown
  for (const secret of params.secrets) {
    try {
      return params.stripe.webhooks.constructEvent(
        params.payload,
        params.signature,
        secret,
      )
    } catch (err) {
      lastError = err
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Invalid signature')
}
