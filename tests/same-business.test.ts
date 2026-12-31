import { describe, expect, it } from 'vitest'
import { customerBelongsToBusiness } from '../lib/same-business'

describe('same-business customer checks', () => {
  it('accepts a customer that belongs to the billing business', () => {
    expect(customerBelongsToBusiness('biz-1', 'biz-1')).toBe(true)
  })

  it('rejects a customer from another business', () => {
    expect(customerBelongsToBusiness('biz-2', 'biz-1')).toBe(false)
    expect(customerBelongsToBusiness(null, 'biz-1')).toBe(false)
    expect(customerBelongsToBusiness('biz-1', undefined)).toBe(false)
  })
})
