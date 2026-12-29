import { describe, expect, it } from 'vitest'
import {
  calculateApplicationFeeCents,
  calculateCardCharge,
  calculateSurchargeCents,
  estimateStripeFeeCents,
  FEE_CONFIG,
} from '../lib/fees'

describe('fee math', () => {
  it('collects 3.5% + $0.30 so the platform nets about 0.6% after Stripe', () => {
    const charge = calculateCardCharge({
      jobAmountCents: 10000,
      surchargeEnabled: false,
    })

    expect(charge.chargeAmountCents).toBe(10000)
    expect(charge.applicationFeeCents).toBe(380)
    expect(charge.estimatedStripeFeeCents).toBe(320)
    expect(charge.estimatedPlatformNetCents).toBe(60)
    expect(charge.businessReceivesCents).toBe(9620)
  })

  it('adds the optional surcharge to the customer total and still nets about 0.6%', () => {
    const charge = calculateCardCharge({
      jobAmountCents: 10000,
      surchargeEnabled: true,
      surchargePercentage: 3.5,
    })

    expect(charge.surchargeAmountCents).toBe(350)
    expect(charge.chargeAmountCents).toBe(10350)
    expect(charge.applicationFeeCents).toBe(392)
    expect(charge.estimatedPlatformNetCents).toBeGreaterThanOrEqual(60)
    expect(charge.estimatedPlatformNetCents).toBeLessThanOrEqual(70)
  })

  it('does not add a surcharge when the toggle is off', () => {
    expect(calculateSurchargeCents(10000, false, 3.5)).toBe(0)
  })

  it('never takes an application fee larger than the charge', () => {
    expect(calculateApplicationFeeCents(20)).toBeLessThan(20)
    expect(estimateStripeFeeCents(0)).toBe(0)
  })

  it('keeps advertised rates in one config object', () => {
    expect(FEE_CONFIG.processingPercent).toBe(3.5)
    expect(FEE_CONFIG.processingFixedCents).toBe(30)
    expect(FEE_CONFIG.platformNetPercent).toBe(0.6)
  })
})
