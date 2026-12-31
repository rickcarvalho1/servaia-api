import { describe, expect, it } from 'vitest'
import { isAdminEmail } from '../lib/admin'

describe('authorization helpers', () => {
  it('rejects missing emails for admin checks', () => {
    process.env.ADMIN_EMAILS = 'admin@example.com'
    expect(isAdminEmail(null)).toBe(false)
    expect(isAdminEmail(undefined)).toBe(false)
    expect(isAdminEmail('')).toBe(false)
  })

  it('requires an exact allow-list match', () => {
    process.env.ADMIN_EMAILS = 'admin@example.com'
    expect(isAdminEmail('admin@example.com')).toBe(true)
    expect(isAdminEmail('admin@example.com.evil')).toBe(false)
  })
})
