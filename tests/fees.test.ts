import { describe, expect, it } from 'vitest'
import {
  calculateAchCharge,
  calculateApplicationFeeCents,
  calculateCardCharge,
  calculateSurchargeCents,
  estimateStripeAchFeeCents,
  estimateStripeFeeCents,
  FEE_CONFIG,
  SURCHARGE_AVAILABLE,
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

  it('does not add a customer surcharge even if a stored toggle is on', () => {
    expect(SURCHARGE_AVAILABLE).toBe(false)
    const charge = calculateCardCharge({
      jobAmountCents: 10000,
      surchargeEnabled: true,
      surchargePercentage: 3.5,
    })

    expect(charge.surchargeAmountCents).toBe(0)
    expect(charge.chargeAmountCents).toBe(10000)
    expect(charge.applicationFeeCents).toBe(380)
    expect(charge.businessReceivesCents).toBe(9620)
    expect(charge.estimatedPlatformNetCents).toBe(60)
  })

  it('does not add a surcharge when the toggle is off', () => {
    expect(calculateSurchargeCents(10000, false, 3.5)).toBe(0)
    expect(calculateSurchargeCents(10000, true, 3.5)).toBe(0)
  })

  it('never takes an application fee larger than the charge', () => {
    expect(calculateApplicationFeeCents(20)).toBeLessThan(20)
    expect(estimateStripeFeeCents(0)).toBe(0)
  })

  it('keeps advertised rates in one config object', () => {
    expect(FEE_CONFIG.processingPercent).toBe(3.5)
    expect(FEE_CONFIG.processingFixedCents).toBe(30)
    expect(FEE_CONFIG.platformNetPercent).toBe(0.6)
    expect(FEE_CONFIG.achPercent).toBe(1)
    expect(FEE_CONFIG.achFixedCents).toBe(0)
  })
})

describe('ACH fee math', () => {
  it('caps Stripe ACH at $5', () => {
    expect(estimateStripeAchFeeCents(10000)).toBe(80)
    expect(estimateStripeAchFeeCents(100000)).toBe(500)
  })

  it('collects a flat 1% with no fixed add-on and no platform cap', () => {
    const small = calculateAchCharge(5000)
    const typical = calculateAchCharge(20000)
    const large = calculateAchCharge(100000)

    expect(small.applicationFeeCents).toBe(50)
    expect(typical.applicationFeeCents).toBe(200)
    expect(large.applicationFeeCents).toBe(1000)
    expect(typical.estimatedStripeFeeCents).toBe(160)
  })

  it('records that a flat 1% can be net-negative after Connect payout fees', () => {
    const charge = calculateAchCharge(20000)
    expect(charge.estimatedPlatformNetCents).toBeLessThan(0)
  })
})
