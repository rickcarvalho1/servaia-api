import { describe, expect, it } from 'vitest'
import Stripe from 'stripe'
import { configuredWebhookSecrets, constructStripeEvent } from '../lib/stripe-webhook'

const stripe = new Stripe('sk_test_webhook_verification', {
  apiVersion: '2026-04-22.dahlia',
})

function signedPayload(secret: string) {
  const payload = JSON.stringify({
    id: 'evt_test',
    object: 'event',
    type: 'account.updated',
    data: { object: { id: 'acct_123', object: 'account' } },
  })
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret })
  return { payload, signature }
}

describe('Stripe webhook secrets', () => {
  it('fails closed when no usable secret is configured', () => {
    expect(configuredWebhookSecrets({})).toEqual([])
    expect(configuredWebhookSecrets({
      STRIPE_WEBHOOK_SECRET: 'whsec_placeholder',
      STRIPE_CONNECT_WEBHOOK_SECRET: '',
    })).toEqual([])
  })

  it('accepts a platform signature or a Connect signature', () => {
    const secrets = configuredWebhookSecrets({
      STRIPE_WEBHOOK_SECRET: 'whsec_platform',
      STRIPE_CONNECT_WEBHOOK_SECRET: 'whsec_connect',
    })

    const platform = signedPayload('whsec_platform')
    const connect = signedPayload('whsec_connect')

    expect(constructStripeEvent({
      stripe,
      payload: platform.payload,
      signature: platform.signature,
      secrets,
    }).type).toBe('account.updated')

    expect(constructStripeEvent({
      stripe,
      payload: connect.payload,
      signature: connect.signature,
      secrets,
    }).type).toBe('account.updated')
  })

  it('rejects a signature that matches neither secret', () => {
    const secrets = configuredWebhookSecrets({
      STRIPE_WEBHOOK_SECRET: 'whsec_platform',
      STRIPE_CONNECT_WEBHOOK_SECRET: 'whsec_connect',
    })
    const other = signedPayload('whsec_other')

    expect(() => constructStripeEvent({
      stripe,
      payload: other.payload,
      signature: other.signature,
      secrets,
    })).toThrow()
  })
})
