import { describe, expect, it } from 'vitest'
import {
  canAddCustomers,
  customerCapMessage,
  FREE_CUSTOMER_LIMIT,
  isProActive,
  planFromSubscriptionStatus,
  remainingCustomerSlots,
} from '../lib/pro'

describe('Pro gating', () => {
  it('does not treat a free business as Pro even if subscription_status is active', () => {
    expect(isProActive({ plan: 'free', subscription_status: 'active' })).toBe(false)
    expect(isProActive({ subscription_status: 'active' })).toBe(false)
  })

  it('unlocks Pro for an active or past_due Pro subscription', () => {
    expect(isProActive({ plan: 'pro', subscription_status: 'active' })).toBe(true)
    expect(isProActive({ plan: 'pro', subscription_status: 'trialing' })).toBe(true)
    expect(isProActive({ plan: 'pro', subscription_status: 'past_due' })).toBe(true)
  })

  it('keeps Pro until the paid period ends after cancellation', () => {
    const future = new Date(Date.now() + 86400000).toISOString()
    const past = new Date(Date.now() - 86400000).toISOString()
    expect(isProActive({ plan: 'pro', subscription_status: 'canceled', pro_current_period_end: future })).toBe(true)
    expect(isProActive({ plan: 'pro', subscription_status: 'canceled', pro_current_period_end: past })).toBe(false)
  })

  it('keeps the stored plan on Pro until a canceled paid period ends', () => {
    const future = new Date(Date.now() + 86400000).toISOString()
    const past = new Date(Date.now() - 86400000).toISOString()
    expect(planFromSubscriptionStatus('active', future)).toBe('pro')
    expect(planFromSubscriptionStatus('canceled', future)).toBe('pro')
    expect(planFromSubscriptionStatus('canceled', past)).toBe('free')
    expect(planFromSubscriptionStatus('canceled', null)).toBe('free')
  })
})

describe('Free customer cap', () => {
  const free = { plan: 'free', subscription_status: 'active' }
  const pro = { plan: 'pro', subscription_status: 'active' }

  it('lets a free business add customers until the 10th', () => {
    expect(FREE_CUSTOMER_LIMIT).toBe(10)
    expect(canAddCustomers(free, 9, 1)).toBe(true)
    expect(canAddCustomers(free, 10, 1)).toBe(false)
  })

  it('lets businesses already over 10 keep customers but not add more', () => {
    expect(canAddCustomers(free, 14, 1)).toBe(false)
    expect(remainingCustomerSlots(free, 14)).toBe(0)
    expect(customerCapMessage(14)).toMatch(/keep your current customers/)
  })

  it('does not cap Pro businesses', () => {
    expect(canAddCustomers(pro, 50, 1)).toBe(true)
    expect(remainingCustomerSlots(pro, 50)).toBeNull()
  })

  it('still lets a canceled Pro business add customers while the paid period is open', () => {
    const future = new Date(Date.now() + 86400000).toISOString()
    const canceled = { plan: 'pro', subscription_status: 'canceled', pro_current_period_end: future }
    expect(canAddCustomers(canceled, 14, 1)).toBe(true)
  })
})
