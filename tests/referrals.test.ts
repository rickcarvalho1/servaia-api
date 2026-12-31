import { describe, expect, it, vi } from 'vitest'
import {
  applyPaidProReferralMonth,
  claimReferralReward,
  isSelfReferral,
  proMonthCreditCents,
  qualifiesForReferralReward,
  referralGrantKind,
  stackedTrialEnd,
  trialGrantUpdate,
  trialRevertUpdate,
  trialShouldRevert,
  yearCapReached,
} from '../lib/referrals'
import { canAddCustomers, isProActive } from '../lib/pro'

describe('referrals', () => {
  it('blocks self-referral by email, phone, user, or connected account', () => {
    expect(isSelfReferral({ owner_email: 'Pat@Example.test' }, { owner_email: 'pat@example.test' })).toBe(true)
    expect(isSelfReferral({ owner_phone: '(555) 0100' }, { owner_phone: '5550100' })).toBe(true)
    expect(isSelfReferral({ owner_id: 'user-1' }, { owner_id: 'user-1' })).toBe(true)
    expect(isSelfReferral({ stripe_account_id: 'acct_1', payout_bank_last4: '6789' }, { stripe_account_id: 'acct_2', payout_bank_last4: '6789' })).toBe(true)
    expect(isSelfReferral({ owner_email: 'a@example.test' }, { owner_email: 'b@example.test' })).toBe(false)
  })

  it('rewards only a real first card charge of at least $20 that was not refunded', () => {
    expect(qualifiesForReferralReward({ amountDollars: 20, paymentStatus: 'charged', paymentMethodType: 'card', livemode: true })).toBe(true)
    expect(qualifiesForReferralReward({ amountDollars: 19.99, paymentStatus: 'charged', livemode: true })).toBe(false)
    expect(qualifiesForReferralReward({ amountDollars: 50, paymentStatus: 'charged', livemode: false })).toBe(false)
    expect(qualifiesForReferralReward({ amountDollars: 50, paymentStatus: 'charged', refunded: true, livemode: true })).toBe(false)
    expect(qualifiesForReferralReward({ amountDollars: 50, paymentStatus: 'charged', priorSuccessfulCardCharges: 1, livemode: true })).toBe(false)
    expect(qualifiesForReferralReward({ amountDollars: 50, paymentStatus: 'paid', paidMethod: 'cash', livemode: true })).toBe(false)
  })

  it('claims a pending reward only once', () => {
    expect(claimReferralReward('pending')).toEqual({ claimed: true, nextStatus: 'rewarded' })
    expect(claimReferralReward('rewarded')).toEqual({ claimed: false, nextStatus: 'rewarded' })
    expect(claimReferralReward('blocked')).toEqual({ claimed: false, nextStatus: 'blocked' })
  })

  it('starts a 30-day Pro trial on Free, stacks months, and reverts without deleting customers', () => {
    const now = new Date('2026-12-30T00:00:00.000Z')
    const started = trialGrantUpdate({ plan: 'free' }, now)
    expect(started).toMatchObject({ plan: 'pro', subscription_status: 'trialing', referral_trial: true })
    expect(started.pro_current_period_end).toBe('2027-01-29T00:00:00.000Z')
    expect(isProActive(started, now)).toBe(true)
    expect(stackedTrialEnd(started.pro_current_period_end, now)).toBe('2027-02-28T00:00:00.000Z')
    expect(trialShouldRevert({ referral_trial: true, pro_current_period_end: '2026-12-01T00:00:00.000Z' }, now)).toBe(true)
    expect(trialShouldRevert({ referral_trial: true, stripe_subscription_id: 'sub_1', pro_current_period_end: '2026-12-01T00:00:00.000Z' }, now)).toBe(false)
    const reverted = trialRevertUpdate()
    expect(reverted).toEqual({ plan: 'free', subscription_status: 'active', referral_trial: false })
    expect(isProActive(reverted, now)).toBe(false)
    expect(canAddCustomers(reverted, 10)).toBe(false)
    expect(canAddCustomers(reverted, 9)).toBe(true)
  })

  it('applies a one-month Pro credit with an idempotency key', async () => {
    expect(referralGrantKind({ plan: 'pro', stripe_subscription_id: 'sub_1' })).toBe('credit')
    expect(referralGrantKind({ plan: 'free' })).toBe('trial')
    expect(proMonthCreditCents()).toBe(-9900)
    const createBalanceTransaction = vi.fn().mockResolvedValue({ id: 'txn_1' })
    const update = vi.fn()
    const result = await applyPaidProReferralMonth(
      { customers: { createBalanceTransaction }, subscriptions: { update } },
      { stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1', plan: 'pro' },
      'referral:ref-1:biz-1',
    )
    expect(result).toEqual({ applied: 'credit' })
    expect(createBalanceTransaction).toHaveBeenCalledWith(
      'cus_1',
      { amount: -9900, currency: 'usd', description: 'Referral free month of Pro' },
      { idempotencyKey: 'referral:ref-1:biz-1' },
    )
    expect(yearCapReached(12)).toBe(true)
    expect(yearCapReached(11)).toBe(false)
  })
})
