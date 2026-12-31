import { afterEach, describe, expect, it } from 'vitest'
import { getAdminEmails, isAdminEmail } from '../lib/admin'

const original = process.env.ADMIN_EMAILS

afterEach(() => {
  if (original === undefined) delete process.env.ADMIN_EMAILS
  else process.env.ADMIN_EMAILS = original
})

describe('admin email allow list', () => {
  it('denies everyone when ADMIN_EMAILS is unset', () => {
    delete process.env.ADMIN_EMAILS
    expect(getAdminEmails()).toEqual([])
    expect(isAdminEmail('owner@example.com')).toBe(false)
  })

  it('matches configured emails case-insensitively', () => {
    process.env.ADMIN_EMAILS = 'Admin@ServaiaPay.com, other@example.com'
    expect(isAdminEmail('admin@servaiapay.com')).toBe(true)
    expect(isAdminEmail('other@example.com')).toBe(true)
    expect(isAdminEmail('stranger@example.com')).toBe(false)
  })
})
